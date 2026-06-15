-- Shared Expenses App Database Schema
-- SQLite via better-sqlite3

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Time-bounded membership: joined_at and left_at define active window
CREATE TABLE IF NOT EXISTS group_memberships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at DATE NOT NULL,
  left_at DATE,
  added_by INTEGER REFERENCES users(id),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(group_id, user_id, joined_at)
);

-- All expenses (including those imported from CSV)
-- amount is ALWAYS stored in INR
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  amount REAL NOT NULL CHECK(amount > 0),
  original_amount REAL,
  original_currency TEXT DEFAULT 'INR',
  exchange_rate REAL DEFAULT 1.0,
  date DATE NOT NULL,
  split_type TEXT NOT NULL CHECK(split_type IN ('equal','exact','percent','shares')),
  paid_by INTEGER NOT NULL REFERENCES users(id),
  created_by INTEGER REFERENCES users(id),
  notes TEXT,
  is_settlement INTEGER DEFAULT 0,
  is_deleted INTEGER DEFAULT 0,
  import_session_id INTEGER REFERENCES import_sessions(id),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Per-person share for each expense
CREATE TABLE IF NOT EXISTS expense_splits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  share_amount REAL NOT NULL,
  share_raw TEXT,
  UNIQUE(expense_id, user_id)
);

-- Recorded settlements between members
CREATE TABLE IF NOT EXISTS settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  payer_id INTEGER NOT NULL REFERENCES users(id),
  payee_id INTEGER NOT NULL REFERENCES users(id),
  amount REAL NOT NULL CHECK(amount > 0),
  date DATE NOT NULL,
  notes TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- One row per CSV import attempt
CREATE TABLE IF NOT EXISTS import_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL,
  status TEXT DEFAULT 'pending' CHECK(status IN ('pending','reviewing','committed','cancelled')),
  total_rows INTEGER DEFAULT 0,
  imported_rows INTEGER DEFAULT 0,
  skipped_rows INTEGER DEFAULT 0,
  group_id INTEGER REFERENCES groups(id),
  created_by INTEGER REFERENCES users(id),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME
);

-- Every anomaly found during import — user reviews each one
CREATE TABLE IF NOT EXISTS import_anomalies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  import_session_id INTEGER NOT NULL REFERENCES import_sessions(id) ON DELETE CASCADE,
  row_number INTEGER,
  anomaly_type TEXT NOT NULL,
  severity TEXT DEFAULT 'warn' CHECK(severity IN ('error','warn','info')),
  description TEXT NOT NULL,
  original_data TEXT,
  suggested_action TEXT,
  user_action TEXT CHECK(user_action IN ('approve','reject','modify') OR user_action IS NULL),
  modified_data TEXT,
  resolved_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Staging table: parsed rows before user approves and commits them
CREATE TABLE IF NOT EXISTS import_staged_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  import_session_id INTEGER NOT NULL REFERENCES import_sessions(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  raw_data TEXT NOT NULL,
  parsed_data TEXT,
  status TEXT DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','committed')),
  anomaly_ids TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
