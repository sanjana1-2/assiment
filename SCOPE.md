# Scope & Database Schema

## CSV Anomaly Policy

The `expenses_export.csv` data contains deliberate errors. The application detects these using a dedicated anomaly detector (`server/utils/anomalyDetector.js`).

Every anomaly detected is surfaced to the user via the UI. The user must decide to `approve` or `reject` the row. "Silent guesses" are explicitly prohibited.

| Code | Description | Policy / Action | Severity |
|---|---|---|---|
| `DUPLICATE_ROW` | Same description, date, amount, payer appear twice | Surface to user; default: skip second, user can approve both if they were separate identical purchases | `warn` |
| `NEGATIVE_AMOUNT` | Amount is < 0 | Surface as a warning. Could be a refund or a mistake. | `warn` |
| `SETTLEMENT_AS_EXPENSE` | Row contains keywords like "settlement" or "paid back" | Flagged. Settlements should go into the `settlements` table, not `expenses`. | `warn` |
| `UNKNOWN_CURRENCY` | Amount string contains non-INR symbols (`$`, `€`, `£`) | Converted automatically using hardcoded exchange rates, but surfaced so the user is aware. | `warn` |
| `MEMBER_NOT_ACTIVE` | Expense dated after a member's `left_at` date | Surface warning; member is automatically excluded from the "equal" split calculation. | `warn` |
| `NEW_MEMBER_BACKDATED` | Expense pre-dates a member's `joined_at` | Surface warning; member is excluded from split. | `warn` |
| `UNKNOWN_MEMBER` | `paid_by` name doesn't exactly match any known user | Attempt a fuzzy match. If found, `warn` and ask user to confirm. If not found, `error` (must reject row). | `error`/`warn` |
| `INVALID_DATE` | Unparseable date string | Fails parsing. Surface as `error`. Row cannot be committed. | `error` |
| `FUTURE_DATE` | Date is > today | Surface as `warn`. May be a planned expense or a typo. | `warn` |
| `MISSING_REQUIRED_FIELD` | Description, amount, date, or paid_by is blank | Surface as `error`. Row cannot be committed. | `error` |
| `INCONSISTENT_SPLIT_TYPE` | Split type not in (`equal`, `exact`, `percent`, `shares`) | Surface as `warn`; defaults to `equal`. | `warn` |
| `AMOUNT_FORMAT_CLEANED` | Amount has commas (e.g. `1,500`) | Cleaned automatically. Surfaced as `info` just so the user knows. | `info` |

---

## Database Schema

Database: SQLite (`server/data/assicom.db`)

```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE group_memberships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at DATE NOT NULL,
  left_at DATE,
  added_by INTEGER REFERENCES users(id),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(group_id, user_id, joined_at)
);

CREATE TABLE expenses (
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

CREATE TABLE expense_splits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  share_amount REAL NOT NULL,
  share_raw TEXT,
  UNIQUE(expense_id, user_id)
);

CREATE TABLE settlements (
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

-- CSV Import Staging Tables

CREATE TABLE import_sessions (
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

CREATE TABLE import_anomalies (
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

CREATE TABLE import_staged_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  import_session_id INTEGER NOT NULL REFERENCES import_sessions(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  raw_data TEXT NOT NULL,
  parsed_data TEXT,
  status TEXT DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','committed')),
  anomaly_ids TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```
