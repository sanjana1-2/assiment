/**
 * balanceEngine.js
 * Computes who owes whom and by how much within a group.
 *
 * Key design decisions:
 * 1. Balances are net: for each person, sum what they paid MINUS what they owe.
 * 2. Membership is time-bounded: a member is only included in expense splits
 *    if they were active on the expense date.
 * 3. Simplified debts: use a greedy algorithm to minimise the number of transactions.
 */

const db = require('../db/database');

/**
 * Compute raw balance per user in a group.
 * Returns { userId -> netBalance } where positive = is owed, negative = owes.
 */
function computeRawBalances(groupId) {
  // What each person paid
  const paid = db.prepare(`
    SELECT paid_by AS user_id, SUM(amount) AS total_paid
    FROM expenses
    WHERE group_id = ? AND is_deleted = 0 AND is_settlement = 0
    GROUP BY paid_by
  `).all(groupId);

  // What each person owes (their splits)
  const owes = db.prepare(`
    SELECT es.user_id, SUM(es.share_amount) AS total_owed
    FROM expense_splits es
    JOIN expenses e ON e.id = es.expense_id
    WHERE e.group_id = ? AND e.is_deleted = 0 AND e.is_settlement = 0
    GROUP BY es.user_id
  `).all(groupId);

  // Settlements adjust balances
  const settlements = db.prepare(`
    SELECT payer_id, payee_id, amount FROM settlements WHERE group_id = ?
  `).all(groupId);

  const balances = {};

  for (const row of paid) {
    balances[row.user_id] = (balances[row.user_id] || 0) + row.total_paid;
  }
  for (const row of owes) {
    balances[row.user_id] = (balances[row.user_id] || 0) - row.total_owed;
  }
  // Settlements: payer's balance goes up (they paid someone), payee's goes down
  for (const s of settlements) {
    balances[s.payer_id] = (balances[s.payer_id] || 0) + s.amount;
    balances[s.payee_id] = (balances[s.payee_id] || 0) - s.amount;
  }

  return balances;
}

/**
 * Greedy debt simplification:
 * Returns minimum transactions to settle all debts.
 * [{ from: userId, to: userId, amount }]
 */
function simplifyDebts(balances) {
  const creditors = []; // owed money (positive balance)
  const debtors = [];   // owe money (negative balance)

  for (const [uid, bal] of Object.entries(balances)) {
    const rounded = Math.round(bal * 100) / 100;
    if (rounded > 0.005) creditors.push({ uid: parseInt(uid), amount: rounded });
    else if (rounded < -0.005) debtors.push({ uid: parseInt(uid), amount: -rounded });
  }

  // Sort descending so largest debts get matched first
  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  const transactions = [];
  let i = 0, j = 0;
  while (i < creditors.length && j < debtors.length) {
    const credit = creditors[i];
    const debt = debtors[j];
    const settle = Math.min(credit.amount, debt.amount);
    const rounded = Math.round(settle * 100) / 100;

    if (rounded > 0.005) {
      transactions.push({ from: debt.uid, to: credit.uid, amount: rounded });
    }

    credit.amount = Math.round((credit.amount - settle) * 100) / 100;
    debt.amount = Math.round((debt.amount - settle) * 100) / 100;

    if (credit.amount < 0.005) i++;
    if (debt.amount < 0.005) j++;
  }

  return transactions;
}

/**
 * Full balance summary for a group with member details.
 */
function getGroupBalances(groupId) {
  const rawBalances = computeRawBalances(groupId);
  const simplified = simplifyDebts(rawBalances);

  // Fetch user names
  const members = db.prepare(`
    SELECT DISTINCT u.id, u.name, u.email
    FROM group_memberships gm JOIN users u ON u.id = gm.user_id
    WHERE gm.group_id = ?
  `).all(groupId);

  const nameMap = {};
  for (const m of members) nameMap[m.id] = m.name;

  const summary = members.map(m => ({
    user_id: m.id,
    name: m.name,
    email: m.email,
    net_balance: Math.round((rawBalances[m.id] || 0) * 100) / 100
  }));

  const simplifiedWithNames = simplified.map(t => ({
    ...t,
    from_name: nameMap[t.from] || `User ${t.from}`,
    to_name: nameMap[t.to] || `User ${t.to}`
  }));

  return { summary, simplified_debts: simplifiedWithNames };
}

/**
 * Get every expense that contributes to a specific user's balance in a group.
 * This satisfies Rohan's requirement: trace exactly which expenses make up a balance.
 */
function getUserExpenseBreakdown(groupId, userId) {
  const paid = db.prepare(`
    SELECT e.id, e.description, e.date, e.amount, e.split_type, e.amount AS contribution,
           'paid' AS role, u.name AS paid_by_name
    FROM expenses e JOIN users u ON u.id = e.paid_by
    WHERE e.group_id = ? AND e.paid_by = ? AND e.is_deleted = 0 AND e.is_settlement = 0
    ORDER BY e.date DESC
  `).all(groupId, userId);

  const owed = db.prepare(`
    SELECT e.id, e.description, e.date, e.amount, e.split_type,
           -es.share_amount AS contribution, 'owes' AS role, u.name AS paid_by_name
    FROM expense_splits es
    JOIN expenses e ON e.id = es.expense_id
    JOIN users u ON u.id = e.paid_by
    WHERE e.group_id = ? AND es.user_id = ? AND e.is_deleted = 0 AND e.is_settlement = 0
    ORDER BY e.date DESC
  `).all(groupId, userId);

  const allItems = [...paid, ...owed].sort((a, b) => new Date(b.date) - new Date(a.date));
  const net = allItems.reduce((sum, item) => sum + item.contribution, 0);

  return {
    user_id: userId,
    net_balance: Math.round(net * 100) / 100,
    breakdown: allItems
  };
}

module.exports = { getGroupBalances, getUserExpenseBreakdown, computeRawBalances, simplifyDebts };
