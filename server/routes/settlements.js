const express = require('express');
const db = require('../db/database');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();
router.use(authMiddleware);

// POST /api/settlements — record a payment between two members
router.post('/', (req, res) => {
  const { group_id, payer_id, payee_id, amount, date, notes } = req.body;
  if (!group_id || !payer_id || !payee_id || !amount || !date) {
    return res.status(400).json({ error: 'group_id, payer_id, payee_id, amount, date are required' });
  }
  if (payer_id === payee_id) {
    return res.status(400).json({ error: 'Payer and payee cannot be the same person' });
  }
  if (parseFloat(amount) <= 0) {
    return res.status(400).json({ error: 'Settlement amount must be positive' });
  }

  const result = db.prepare(`
    INSERT INTO settlements (group_id, payer_id, payee_id, amount, date, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(group_id, payer_id, payee_id, parseFloat(amount), date, notes || null, req.user.id);

  const settlement = db.prepare(`
    SELECT s.*, 
           p.name AS payer_name, pay.name AS payee_name
    FROM settlements s
    JOIN users p ON p.id = s.payer_id
    JOIN users pay ON pay.id = s.payee_id
    WHERE s.id = ?
  `).get(result.lastInsertRowid);

  res.status(201).json({ settlement });
});

// GET /api/settlements?group_id=X — list settlements for a group
router.get('/', (req, res) => {
  const { group_id } = req.query;
  if (!group_id) return res.status(400).json({ error: 'group_id is required' });

  const isMember = db.prepare(
    'SELECT 1 FROM group_memberships WHERE group_id = ? AND user_id = ?'
  ).get(group_id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Access denied' });

  const settlements = db.prepare(`
    SELECT s.*, p.name AS payer_name, pay.name AS payee_name
    FROM settlements s
    JOIN users p ON p.id = s.payer_id
    JOIN users pay ON pay.id = s.payee_id
    WHERE s.group_id = ?
    ORDER BY s.date DESC, s.created_at DESC
  `).all(group_id);

  res.json({ settlements });
});

// DELETE /api/settlements/:id — delete a settlement
router.delete('/:id', (req, res) => {
  const settlement = db.prepare('SELECT * FROM settlements WHERE id = ?').get(req.params.id);
  if (!settlement) return res.status(404).json({ error: 'Settlement not found' });

  db.prepare('DELETE FROM settlements WHERE id = ?').run(req.params.id);
  res.json({ message: 'Settlement deleted' });
});

module.exports = router;
