const db = require('./db/database');

try {
  // Get latest session
  const session = db.prepare('SELECT id FROM import_sessions ORDER BY id DESC LIMIT 1').get();
  if (!session) {
    console.log('No sessions found.');
    process.exit(0);
  }
  const sessionId = session.id;

  // Get latest anomaly
  const anomaly = db.prepare('SELECT * FROM import_anomalies WHERE import_session_id = ? LIMIT 1').get(sessionId);
  if (!anomaly) {
    console.log('No anomalies found for session', sessionId);
    process.exit(0);
  }

  console.log('Found anomaly:', anomaly);

  // Try the UPDATE that happens on Reject
  console.log('Attempting UPDATE import_anomalies...');
  db.prepare(`
    UPDATE import_anomalies 
    SET user_action = ?, modified_data = ?, resolved_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run('reject', null, anomaly.id);
  console.log('✅ UPDATE import_anomalies succeeded.');

  console.log('Attempting UPDATE import_staged_rows...');
  db.prepare(
    'UPDATE import_staged_rows SET status = "rejected" WHERE import_session_id = ? AND row_number = ?'
  ).run(sessionId, anomaly.row_number);
  console.log('✅ UPDATE import_staged_rows succeeded.');

  console.log('Attempting commit simulation...');
  const staged = db.prepare('SELECT * FROM import_staged_rows WHERE import_session_id = ? LIMIT 1').get(sessionId);
  console.log('Staged row:', staged);

} catch (error) {
  console.error('❌ ERROR CAUGHT:', error.message);
  console.error(error.stack);
}
