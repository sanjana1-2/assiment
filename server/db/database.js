const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, '..', 'data', 'assicom.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

// Ensure data directory exists
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(DB_PATH);

// Enable WAL mode and foreign keys
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Run schema on startup (idempotent — uses CREATE TABLE IF NOT EXISTS)
const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
db.exec(schema);

console.log(`[DB] Connected to SQLite at ${DB_PATH}`);

try {
  db.exec('ALTER TABLE import_anomalies ADD COLUMN resolved_at DATETIME;');
  console.log('[DB] ✅ Added missing resolved_at column');
} catch (e) { }

try {
  const duplicates = db.prepare(`SELECT group_id, user_id, COUNT(*) as count FROM group_memberships GROUP BY group_id, user_id HAVING count > 1`).all();
  if (duplicates.length > 0) {
    for (const dup of duplicates) {
      db.prepare(`DELETE FROM group_memberships WHERE group_id = ? AND user_id = ? AND id NOT IN (SELECT MIN(id) FROM group_memberships WHERE group_id = ? AND user_id = ?)`).run(dup.group_id, dup.user_id, dup.group_id, dup.user_id);
      console.log(`[DB] ✅ Removed duplicate membership for user_id ${dup.user_id}`);
    }
  }
} catch (e) {
  console.error('[DB] ❌ Error cleaning duplicates:', e.message);
}

module.exports = db;
