const express = require('express');
const multer = require('multer');
const { parse } = require('csv-parse/sync');
const path = require('path');
const fs = require('fs');
const db = require('../db/database');
const { authMiddleware } = require('../middleware/auth');
const { detectAnomalies } = require('../utils/anomalyDetector');
const { computeSplits } = require('../utils/splitEngine');

const router = express.Router();
router.use(authMiddleware);

// Configure multer for CSV uploads
const upload = multer({
  dest: path.join(__dirname, '..', 'data', 'uploads'),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'text/csv' || file.originalname.endsWith('.csv')) {
      cb(null, true);
    } else {
      cb(new Error('Only CSV files are allowed'));
    }
  }
});

// ─────────────────────────────────────────────────────────────
// POST /api/import/upload
// Upload CSV, parse it, detect anomalies, create import session
// ─────────────────────────────────────────────────────────────
router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  const { group_id } = req.body;
  if (!group_id) return res.status(400).json({ error: 'group_id is required' });

  // Read file
  const csvContent = fs.readFileSync(req.file.path, 'utf8');
  let rows;
  try {
    rows = parse(csvContent, {
      columns: true,        // use first row as headers
      skip_empty_lines: true,
      trim: true,
      bom: true,            // handle BOM if present
    });
  } catch (err) {
    return res.status(400).json({ error: `CSV parse failed: ${err.message}` });
  }

  // Get group members for anomaly context
  const members = db.prepare(`
    SELECT u.id, u.name, gm.joined_at, gm.left_at
    FROM group_memberships gm JOIN users u ON u.id = gm.user_id
    WHERE gm.group_id = ?
  `).all(group_id);

  // Create import session
  const session = db.prepare(`
    INSERT INTO import_sessions (filename, status, total_rows, group_id, created_by)
    VALUES (?, 'pending', ?, ?, ?)
  `).run(req.file.originalname, rows.length, group_id, req.user.id);
  const sessionId = session.lastInsertRowid;

  // Run anomaly detection across all rows
  const seenRows = new Map();
  const context = { members, allRows: rows, seenRows };
  const stagedRows = [];
  const allAnomalies = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNumber = i + 1;
    const { anomalies, parsed } = detectAnomalies(row, rowNumber, context);

    allAnomalies.push(...anomalies);

    // Store staged row
    const hasError = anomalies.some(a => a.severity === 'error');
    db.prepare(`
      INSERT INTO import_staged_rows (import_session_id, row_number, raw_data, parsed_data, status)
      VALUES (?, ?, ?, ?, ?)
    `).run(sessionId, rowNumber, JSON.stringify(row), JSON.stringify(parsed), hasError ? 'pending' : 'approved');

    stagedRows.push({ row_number: rowNumber, raw: row, parsed, anomalies, status: hasError ? 'pending' : 'approved' });
  }

  // Store anomalies in DB
  const insertAnomaly = db.prepare(`
    INSERT INTO import_anomalies (import_session_id, row_number, anomaly_type, severity, description, original_data, suggested_action)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const a of allAnomalies) {
    insertAnomaly.run(sessionId, a.row_number, a.anomaly_type, a.severity, a.description, JSON.stringify(rows[a.row_number - 1]), a.suggested_action);
  }

  // Update session with anomaly count
  db.prepare(`UPDATE import_sessions SET status = 'reviewing' WHERE id = ?`).run(sessionId);

  // Clean up uploaded file
  fs.unlink(req.file.path, () => {});

  res.json({
    session_id: sessionId,
    total_rows: rows.length,
    anomaly_count: allAnomalies.length,
    error_count: allAnomalies.filter(a => a.severity === 'error').length,
    warn_count: allAnomalies.filter(a => a.severity === 'warn').length,
    rows: stagedRows
  });
});

// ─────────────────────────────────────────────────────────────
// GET /api/import/:sessionId — get session with all anomalies
// ─────────────────────────────────────────────────────────────
router.get('/:sessionId', (req, res) => {
  const session = db.prepare('SELECT * FROM import_sessions WHERE id = ?').get(req.params.sessionId);
  if (!session) return res.status(404).json({ error: 'Import session not found' });

  const anomalies = db.prepare(
    'SELECT * FROM import_anomalies WHERE import_session_id = ? ORDER BY row_number, id'
  ).all(req.params.sessionId);

  const staged = db.prepare(
    'SELECT * FROM import_staged_rows WHERE import_session_id = ? ORDER BY row_number'
  ).all(req.params.sessionId);

  res.json({ session, anomalies, staged });
});

// ─────────────────────────────────────────────────────────────
// PATCH /api/import/:sessionId/anomalies/:anomalyId
// User approves / rejects / modifies an anomaly — Meera's requirement
// ─────────────────────────────────────────────────────────────
router.patch('/:sessionId/anomalies/:anomalyId', (req, res) => {
  const { user_action, modified_data } = req.body;
  if (!['approve', 'reject', 'modify'].includes(user_action)) {
    return res.status(400).json({ error: 'user_action must be approve, reject, or modify' });
  }

  try {
    const anomaly = db.prepare(
      'SELECT * FROM import_anomalies WHERE id = ? AND import_session_id = ?'
    ).get(req.params.anomalyId, req.params.sessionId);
    
    if (!anomaly) return res.status(404).json({ error: 'Anomaly not found' });

    let modifiedStr = null;
    if (modified_data) {
      modifiedStr = typeof modified_data === 'string' ? modified_data : JSON.stringify(modified_data);
    }

    // Try to update with resolved_at, if column missing, fallback without it
    try {
      db.prepare(`
        UPDATE import_anomalies 
        SET user_action = ?, modified_data = ?, resolved_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(user_action, modifiedStr, anomaly.id);
    } catch (e) {
      if (e.message.includes('no such column: resolved_at')) {
        db.prepare(`
          UPDATE import_anomalies 
          SET user_action = ?, modified_data = ?
          WHERE id = ?
        `).run(user_action, modifiedStr, anomaly.id);
      } else {
        throw e;
      }
    }

    if (user_action === 'reject') {
      db.prepare(
        "UPDATE import_staged_rows SET status = 'rejected' WHERE import_session_id = ? AND row_number = ?"
      ).run(req.params.sessionId, anomaly.row_number);
    }

    res.json({ message: `Anomaly ${user_action}d` });
  } catch (error) {
    console.error('PATCH Anomaly Error:', error);
    res.status(500).json({ error: error.message || 'Unknown string error' });
  }
});

// ─────────────────────────────────────────────────────────────
// POST /api/import/:sessionId/commit
// Commit all approved rows to the expenses table
// ─────────────────────────────────────────────────────────────
router.post('/:sessionId/commit', (req, res) => {
  const session = db.prepare('SELECT * FROM import_sessions WHERE id = ?').get(req.params.sessionId);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.status === 'committed') return res.status(400).json({ error: 'Already committed' });

  const members = db.prepare(`
    SELECT u.id, u.name, u.email, gm.joined_at, gm.left_at
    FROM group_memberships gm JOIN users u ON u.id = gm.user_id
    WHERE gm.group_id = ?
  `).all(session.group_id);
  const memberByName = {};
  for (const m of members) memberByName[m.name.toLowerCase()] = m;

  const stagedRows = db.prepare(
    "SELECT * FROM import_staged_rows WHERE import_session_id = ? AND status IN ('approved','pending') ORDER BY row_number"
  ).all(session.id);

  const report = { imported: [], skipped: [], errors: [] };

  const commitTx = db.transaction(() => {
    for (const staged of stagedRows) {
      const raw = JSON.parse(staged.raw_data);
      const parsed = JSON.parse(staged.parsed_data || '{}');

      // Skip rows with unresolved errors
      const hasUnresolvedError = db.prepare(`
        SELECT 1 FROM import_anomalies
        WHERE import_session_id = ? AND row_number = ? AND severity = 'error' AND user_action IS NULL
      `).get(session.id, staged.row_number);
      if (hasUnresolvedError) {
        report.skipped.push({ row: staged.row_number, reason: 'Unresolved error anomaly' });
        continue;
      }

      // Skip if user rejected
      const rejected = db.prepare(`
        SELECT 1 FROM import_anomalies
        WHERE import_session_id = ? AND row_number = ? AND user_action = 'reject'
      `).get(session.id, staged.row_number);
      if (rejected) {
        report.skipped.push({ row: staged.row_number, reason: 'Rejected by user' });
        continue;
      }

      // Resolve data — prefer modified_data from anomaly resolution
      const modified = db.prepare(`
        SELECT modified_data FROM import_anomalies
        WHERE import_session_id = ? AND row_number = ? AND modified_data IS NOT NULL
        LIMIT 1
      `).get(session.id, staged.row_number);
      const rowData = modified ? JSON.parse(modified.modified_data) : raw;

      // Normalize fields
      const description = rowData.description || rowData.Description || rowData.name || rowData.Name;
      const paidByRaw = String(rowData.paid_by || rowData['paid by'] || rowData['Paid By'] || rowData.paidBy || '').trim().toLowerCase();
      const paidByMember = memberByName[paidByRaw] || Object.values(memberByName).find(m =>
        m.name.toLowerCase().includes(paidByRaw) || paidByRaw.includes(m.name.toLowerCase())
      );

      if (!paidByMember) {
        report.errors.push({ row: staged.row_number, reason: `Cannot resolve paid_by "${paidByRaw}"` });
        continue;
      }

      const amountINR = parsed.amountINR || parseFloat(rowData.amount || rowData.Amount || 0);
      const date = parsed.date || rowData.date || rowData.Date;
      const splitType = parsed.split_type || 'equal';
      const currency = parsed.originalCurrency || 'INR';
      const exchangeRate = parsed.exchangeRate || 1.0;

      if (!description || !amountINR || amountINR <= 0 || !date) {
        report.errors.push({ row: staged.row_number, reason: 'Missing description, date, or amount must be greater than 0' });
        continue;
      }

      // Check if this is a settlement
      const isSettlement = parsed.likely_settlement || false;

      if (isSettlement) {
        // Determine payee from notes or description
        report.skipped.push({ row: staged.row_number, reason: 'Flagged as settlement — review manually in Settlements tab' });
        continue;
      }

      // Get active members on expense date for equal split
      const activeMemberIds = members
        .filter(m => m.joined_at <= date && (m.left_at === null || m.left_at >= date))
        .map(m => m.id);

      let splits;
      try {
        splits = computeSplits(splitType, Math.abs(amountINR), activeMemberIds, null);
      } catch (e) {
        report.errors.push({ row: staged.row_number, reason: `Split computation failed: ${e.message}` });
        continue;
      }

      // Insert expense
      const expResult = db.prepare(`
        INSERT INTO expenses (group_id, description, amount, original_amount, original_currency,
          exchange_rate, date, split_type, paid_by, created_by, is_settlement, import_session_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        session.group_id, description, Math.abs(amountINR),
        parsed.originalAmount || amountINR, currency,
        exchangeRate, date, splitType,
        paidByMember.id, req.user.id, session.id
      );

      // Insert splits
      const insertSplit = db.prepare(
        'INSERT INTO expense_splits (expense_id, user_id, share_amount) VALUES (?, ?, ?)'
      );
      for (const s of splits) {
        insertSplit.run(expResult.lastInsertRowid, s.user_id, s.share_amount);
      }

      db.prepare("UPDATE import_staged_rows SET status = 'committed' WHERE id = ?").run(staged.id);
      report.imported.push({ row: staged.row_number, expense_id: expResult.lastInsertRowid, description });
    }

    // Mark session complete
    db.prepare(`
      UPDATE import_sessions SET status = 'committed', imported_rows = ?, skipped_rows = ?, completed_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(report.imported.length, report.skipped.length, session.id);
  });

  try {
    commitTx();
    res.json({ report, session_id: session.id });
  } catch (err) {
    console.error('Commit Error:', err);
    require('fs').writeFileSync(require('path').join(__dirname, '..', 'error_log.txt'), 'COMMIT ERROR: ' + err.message + '\n' + err.stack);
    res.status(500).json({ error: 'Commit failed: ' + err.message });
  }
});

// ─────────────────────────────────────────────────────────────
// GET /api/import/:sessionId/report — download import report
// ─────────────────────────────────────────────────────────────
router.get('/:sessionId/report', (req, res) => {
  const session = db.prepare('SELECT * FROM import_sessions WHERE id = ?').get(req.params.sessionId);
  if (!session) return res.status(404).json({ error: 'Session not found' });

  const anomalies = db.prepare(
    'SELECT * FROM import_anomalies WHERE import_session_id = ? ORDER BY row_number'
  ).all(req.params.sessionId);

  const staged = db.prepare(
    'SELECT * FROM import_staged_rows WHERE import_session_id = ? ORDER BY row_number'
  ).all(req.params.sessionId);

  const report = {
    session,
    generated_at: new Date().toISOString(),
    summary: {
      total_rows: session.total_rows,
      imported: session.imported_rows,
      skipped: session.skipped_rows,
      anomaly_count: anomalies.length,
      by_severity: {
        error: anomalies.filter(a => a.severity === 'error').length,
        warn: anomalies.filter(a => a.severity === 'warn').length,
        info: anomalies.filter(a => a.severity === 'info').length,
      }
    },
    anomalies: anomalies.map(a => ({
      row: a.row_number,
      type: a.anomaly_type,
      severity: a.severity,
      description: a.description,
      suggested_action: a.suggested_action,
      user_action: a.user_action || 'pending',
      resolved: !!a.resolved_at
    }))
  };

  res.json(report);
});

module.exports = router;
