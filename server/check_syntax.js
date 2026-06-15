try {
  require('./routes/import.js');
  require('./db/database.js');
  console.log('No syntax errors.');
} catch (e) {
  console.log('Syntax error:', e);
}
