const db = require('./db/database');
const info = db.prepare("PRAGMA table_info(import_anomalies)").all();
console.log(info);
