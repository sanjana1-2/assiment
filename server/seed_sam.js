const db = require('./db/database');

const members = ['Sam'];

try {
  const insertUser = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)');
  const checkUser = db.prepare('SELECT id FROM users WHERE email = ?');
  const getGroups = db.prepare('SELECT id FROM groups');
  const addMember = db.prepare('INSERT INTO group_memberships (group_id, user_id, joined_at) VALUES (?, ?, ?)');

  const groups = getGroups.all();
  if (groups.length === 0) {
    console.log('⚠ No groups found.');
    process.exit(1);
  }

  db.transaction(() => {
    for (const name of members) {
      const email = `${name.toLowerCase()}@example.com`;
      let user = checkUser.get(email);
      
      if (!user) {
        const res = insertUser.run(name, email, 'hashed_password');
        user = { id: res.lastInsertRowid };
        console.log(`✅ Created user: ${name}`);
      } else {
        console.log(`ℹ User already exists: ${name}`);
      }

      for (const group of groups) {
        try {
          addMember.run(group.id, user.id, '2026-04-01'); // Added around April when Sam moved in
          console.log(`   Added ${name} to group ID ${group.id}`);
        } catch (e) {
        }
      }
    }
  })();
  
  console.log('\n🎉 Sam seeded successfully!');
} catch (error) {
  console.error('Error seeding DB:', error);
}
