const express = require('express');
const { authMiddleware } = require('../middleware/auth');
const { getGroupBalances, getUserExpenseBreakdown } = require('../utils/balanceEngine');
const db = require('../db/database');

const router = express.Router();
router.use(authMiddleware);

// GET /api/balances?group_id=X — full group balance summary + simplified debts
router.get('/', (req, res) => {
  const { group_id } = req.query;
  if (!group_id) return res.status(400).json({ error: 'group_id is required' });

  const isMember = db.prepare(
    'SELECT 1 FROM group_memberships WHERE group_id = ? AND user_id = ?'
  ).get(group_id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Access denied' });

  const balances = getGroupBalances(group_id);
  res.json(balances);
});

// GET /api/balances/breakdown?group_id=X&user_id=Y
// Returns every expense contributing to user Y's balance — Rohan's requirement
router.get('/breakdown', (req, res) => {
  const { group_id, user_id } = req.query;
  if (!group_id || !user_id) {
    return res.status(400).json({ error: 'group_id and user_id are required' });
  }

  const isMember = db.prepare(
    'SELECT 1 FROM group_memberships WHERE group_id = ? AND user_id = ?'
  ).get(group_id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Access denied' });

  const breakdown = getUserExpenseBreakdown(group_id, user_id);
  const user = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(user_id);
  res.json({ user, ...breakdown });
});

module.exports = router;
