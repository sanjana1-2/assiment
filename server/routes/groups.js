const express = require('express');
const db = require('../db/database');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();
router.use(authMiddleware);

// GET /api/groups — list groups the current user belongs to
router.get('/', (req, res) => {
  const groups = db.prepare(`
    SELECT g.*, 
           u.name AS created_by_name,
           (SELECT COUNT(*) FROM group_memberships gm 
            WHERE gm.group_id = g.id AND gm.left_at IS NULL) AS active_member_count
    FROM groups g
    JOIN group_memberships gm ON gm.group_id = g.id AND gm.user_id = ?
    LEFT JOIN users u ON u.id = g.created_by
    ORDER BY g.created_at DESC
  `).all(req.user.id);
  res.json({ groups });
});

// POST /api/groups — create a new group
router.post('/', (req, res) => {
  const { name, description, member_ids, joined_at } = req.body;
  if (!name) return res.status(400).json({ error: 'Group name is required' });

  const effectiveDate = joined_at || new Date().toISOString().slice(0, 10);

  const createGroup = db.transaction(() => {
    const result = db.prepare(
      'INSERT INTO groups (name, description, created_by) VALUES (?, ?, ?)'
    ).run(name.trim(), description || null, req.user.id);
    const groupId = result.lastInsertRowid;

    // Add creator as member
    db.prepare(
      'INSERT INTO group_memberships (group_id, user_id, joined_at, added_by) VALUES (?, ?, ?, ?)'
    ).run(groupId, req.user.id, effectiveDate, req.user.id);

    // Add additional members if provided
    if (member_ids && Array.isArray(member_ids)) {
      for (const uid of member_ids) {
        if (uid !== req.user.id) {
          db.prepare(
            'INSERT OR IGNORE INTO group_memberships (group_id, user_id, joined_at, added_by) VALUES (?, ?, ?, ?)'
          ).run(groupId, uid, effectiveDate, req.user.id);
        }
      }
    }
    return groupId;
  });

  const groupId = createGroup();
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  res.status(201).json({ group });
});

// GET /api/groups/:id — get group details with members
router.get('/:id', (req, res) => {
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(req.params.id);
  if (!group) return res.status(404).json({ error: 'Group not found' });

  // Check user is a member (current or past)
  const isMember = db.prepare(
    'SELECT 1 FROM group_memberships WHERE group_id = ? AND user_id = ?'
  ).get(req.params.id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Access denied' });

  const members = db.prepare(`
    SELECT gm.*, u.name, u.email,
           CASE WHEN gm.left_at IS NULL THEN 1 ELSE 0 END AS is_active
    FROM group_memberships gm
    JOIN users u ON u.id = gm.user_id
    WHERE gm.group_id = ?
    ORDER BY gm.joined_at ASC
  `).all(req.params.id);

  res.json({ group, members });
});

// PATCH /api/groups/:id — update group name/description
router.patch('/:id', (req, res) => {
  const { name, description } = req.body;
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(req.params.id);
  if (!group) return res.status(404).json({ error: 'Group not found' });
  if (group.created_by !== req.user.id) return res.status(403).json({ error: 'Only group creator can edit' });

  db.prepare('UPDATE groups SET name = ?, description = ? WHERE id = ?')
    .run(name || group.name, description ?? group.description, req.params.id);

  res.json({ group: db.prepare('SELECT * FROM groups WHERE id = ?').get(req.params.id) });
});

// POST /api/groups/:id/members — add a member with effective date
router.post('/:id/members', (req, res) => {
  const { user_id, joined_at } = req.body;
  if (!user_id || !joined_at) {
    return res.status(400).json({ error: 'user_id and joined_at are required' });
  }

  const user = db.prepare('SELECT id, name FROM users WHERE id = ?').get(user_id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  try {
    db.prepare(
      'INSERT INTO group_memberships (group_id, user_id, joined_at, added_by) VALUES (?, ?, ?, ?)'
    ).run(req.params.id, user_id, joined_at, req.user.id);
    res.status(201).json({ message: `${user.name} added to group from ${joined_at}` });
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(409).json({ error: 'Member already has an entry with that join date' });
    }
    throw err;
  }
});

// PATCH /api/groups/:id/members/:userId/leave — record a leave date
router.patch('/:id/members/:userId/leave', (req, res) => {
  const { left_at } = req.body;
  if (!left_at) return res.status(400).json({ error: 'left_at date is required' });

  const membership = db.prepare(
    'SELECT * FROM group_memberships WHERE group_id = ? AND user_id = ? AND left_at IS NULL'
  ).get(req.params.id, req.params.userId);
  if (!membership) return res.status(404).json({ error: 'Active membership not found' });

  db.prepare(
    'UPDATE group_memberships SET left_at = ? WHERE id = ?'
  ).run(left_at, membership.id);

  res.json({ message: 'Member marked as left', left_at });
});

module.exports = router;
