const express = require('express');
const db = require('../db/database');
const { authMiddleware } = require('../middleware/auth');
const { computeSplits } = require('../utils/splitEngine');

const router = express.Router();
router.use(authMiddleware);

// GET /api/expenses?group_id=X — list expenses for a group
router.get('/', (req, res) => {
  const { group_id } = req.query;
  if (!group_id) return res.status(400).json({ error: 'group_id query param required' });

  // Verify membership
  const isMember = db.prepare(
    'SELECT 1 FROM group_memberships WHERE group_id = ? AND user_id = ?'
  ).get(group_id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Access denied' });

  const expenses = db.prepare(`
    SELECT e.*, u.name AS paid_by_name
    FROM expenses e
    JOIN users u ON u.id = e.paid_by
    WHERE e.group_id = ? AND e.is_deleted = 0
    ORDER BY e.date DESC, e.created_at DESC
  `).all(group_id);

  res.json({ expenses });
});

// POST /api/expenses — create a new expense
router.post('/', (req, res) => {
  const {
    group_id, description, amount, currency, exchange_rate,
    date, split_type, paid_by, notes, splits
  } = req.body;

  if (!group_id || !description || !amount || !date || !split_type || !paid_by) {
    return res.status(400).json({ error: 'Missing required fields: group_id, description, amount, date, split_type, paid_by' });
  }

  if (!['equal', 'exact', 'percent', 'shares'].includes(split_type)) {
    return res.status(400).json({ error: 'split_type must be one of: equal, exact, percent, shares' });
  }

  const amountINR = parseFloat(amount) * (parseFloat(exchange_rate) || 1.0);

  // Get active members on expense date for 'equal' splits
  const activeMembers = db.prepare(`
    SELECT user_id FROM group_memberships
    WHERE group_id = ? AND joined_at <= ? AND (left_at IS NULL OR left_at >= ?)
  `).all(group_id, date, date);

  let computedSplits;
  try {
    computedSplits = computeSplits(split_type, amountINR, activeMembers.map(m => m.user_id), splits);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const createExpense = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO expenses (group_id, description, amount, original_amount, original_currency,
        exchange_rate, date, split_type, paid_by, created_by, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      group_id, description, amountINR, amount,
      currency || 'INR', exchange_rate || 1.0,
      date, split_type, paid_by, req.user.id, notes || null
    );

    const expenseId = result.lastInsertRowid;
    const insertSplit = db.prepare(
      'INSERT INTO expense_splits (expense_id, user_id, share_amount, share_raw) VALUES (?, ?, ?, ?)'
    );
    for (const split of computedSplits) {
      insertSplit.run(expenseId, split.user_id, split.share_amount, split.share_raw || null);
    }
    return expenseId;
  });

  const expenseId = createExpense();
  const expense = db.prepare(`
    SELECT e.*, u.name AS paid_by_name FROM expenses e
    JOIN users u ON u.id = e.paid_by WHERE e.id = ?
  `).get(expenseId);
  const splitDetails = db.prepare(`
    SELECT es.*, u.name FROM expense_splits es JOIN users u ON u.id = es.user_id WHERE es.expense_id = ?
  `).all(expenseId);

  res.status(201).json({ expense, splits: splitDetails });
});

// GET /api/expenses/:id — get expense detail with full splits
router.get('/:id', (req, res) => {
  const expense = db.prepare(`
    SELECT e.*, u.name AS paid_by_name, cb.name AS created_by_name
    FROM expenses e
    JOIN users u ON u.id = e.paid_by
    LEFT JOIN users cb ON cb.id = e.created_by
    WHERE e.id = ? AND e.is_deleted = 0
  `).get(req.params.id);

  if (!expense) return res.status(404).json({ error: 'Expense not found' });

  // Check access
  const isMember = db.prepare(
    'SELECT 1 FROM group_memberships WHERE group_id = ? AND user_id = ?'
  ).get(expense.group_id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Access denied' });

  const splits = db.prepare(`
    SELECT es.*, u.name, u.email FROM expense_splits es
    JOIN users u ON u.id = es.user_id WHERE es.expense_id = ?
    ORDER BY es.share_amount DESC
  `).all(req.params.id);

  res.json({ expense, splits });
});

// PATCH /api/expenses/:id — edit an expense
router.patch('/:id', (req, res) => {
  const expense = db.prepare('SELECT * FROM expenses WHERE id = ? AND is_deleted = 0').get(req.params.id);
  if (!expense) return res.status(404).json({ error: 'Expense not found' });

  const {
    description, amount, currency, exchange_rate,
    date, split_type, paid_by, notes, splits
  } = req.body;

  const newAmount = amount ? parseFloat(amount) * (parseFloat(exchange_rate) || 1.0) : expense.amount;
  const newDate = date || expense.date;
  const newSplitType = split_type || expense.split_type;

  const activeMembers = db.prepare(`
    SELECT user_id FROM group_memberships
    WHERE group_id = ? AND joined_at <= ? AND (left_at IS NULL OR left_at >= ?)
  `).all(expense.group_id, newDate, newDate);

  let computedSplits;
  try {
    computedSplits = computeSplits(newSplitType, newAmount, activeMembers.map(m => m.user_id), splits);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  db.transaction(() => {
    db.prepare(`
      UPDATE expenses SET description=?, amount=?, original_amount=?, original_currency=?,
        exchange_rate=?, date=?, split_type=?, paid_by=?, notes=?
      WHERE id=?
    `).run(
      description || expense.description,
      newAmount, amount || expense.original_amount,
      currency || expense.original_currency,
      exchange_rate || expense.exchange_rate,
      newDate, newSplitType,
      paid_by || expense.paid_by,
      notes ?? expense.notes,
      req.params.id
    );
    db.prepare('DELETE FROM expense_splits WHERE expense_id = ?').run(req.params.id);
    const insertSplit = db.prepare(
      'INSERT INTO expense_splits (expense_id, user_id, share_amount, share_raw) VALUES (?, ?, ?, ?)'
    );
    for (const split of computedSplits) {
      insertSplit.run(req.params.id, split.user_id, split.share_amount, split.share_raw || null);
    }
  })();

  const updated = db.prepare('SELECT e.*, u.name AS paid_by_name FROM expenses e JOIN users u ON u.id = e.paid_by WHERE e.id = ?').get(req.params.id);
  res.json({ expense: updated });
});

// DELETE /api/expenses/:id — soft delete
router.delete('/:id', (req, res) => {
  const expense = db.prepare('SELECT * FROM expenses WHERE id = ? AND is_deleted = 0').get(req.params.id);
  if (!expense) return res.status(404).json({ error: 'Expense not found' });

  db.prepare('UPDATE expenses SET is_deleted = 1 WHERE id = ?').run(req.params.id);
  res.json({ message: 'Expense deleted' });
});

module.exports = router;
