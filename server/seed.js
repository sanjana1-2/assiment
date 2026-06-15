const db = require('./db/database');

const members = ['Aisha', 'Priya', 'Rohan', 'Dev', 'Meera'];

try {
  const insertUser = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)');
  const checkUser = db.prepare('SELECT id FROM users WHERE email = ?');
  const getGroups = db.prepare('SELECT id FROM groups');
  const addMember = db.prepare('INSERT INTO group_memberships (group_id, user_id, joined_at) VALUES (?, ?, ?)');

  const groups = getGroups.all();
  if (groups.length === 0) {
    console.log('⚠ No groups found. Create a group in the UI first!');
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
          addMember.run(group.id, user.id, '2026-01-01');
          console.log(`   Added ${name} to group ID ${group.id}`);
        } catch (e) {
          // Ignore unique constraint if already in group
        }
      }
    }
  })();
  
  console.log('\n🎉 All members seeded successfully! You can now retry your CSV import.');
} catch (error) {
  console.error('Error seeding DB:', error);
}
