const db = require('./db/database');

try {
  // 1. Fix missing resolved_at column if it exists
  try {
    db.exec('ALTER TABLE import_anomalies ADD COLUMN resolved_at DATETIME;');
    console.log('✅ Added resolved_at to import_anomalies');
  } catch (e) {
    // Column might already exist
  }

  // 2. Remove duplicate group memberships
  console.log('Cleaning up duplicate group members...');
  const duplicates = db.prepare(`
    SELECT group_id, user_id, COUNT(*) as count 
    FROM group_memberships 
    GROUP BY group_id, user_id 
    HAVING count > 1
  `).all();

  if (duplicates.length > 0) {
    for (const dup of duplicates) {
      // Keep only the first membership (min ID)
      db.prepare(`
        DELETE FROM group_memberships 
        WHERE group_id = ? AND user_id = ? 
        AND id NOT IN (
          SELECT MIN(id) FROM group_memberships WHERE group_id = ? AND user_id = ?
        )
      `).run(dup.group_id, dup.user_id, dup.group_id, dup.user_id);
      console.log(`✅ Removed duplicate membership for user_id ${dup.user_id} in group_id ${dup.group_id}`);
    }
  } else {
    console.log('✅ No duplicate members found.');
  }

  console.log('\n🎉 Database fixed! You can now resume your import.');

} catch (error) {
  console.error('Error fixing DB:', error);
}
