/**
 * splitEngine.js
 * Computes per-person share amounts for an expense.
 * Supports: equal, exact, percent, shares
 */

/**
 * @param {string} splitType - 'equal' | 'exact' | 'percent' | 'shares'
 * @param {number} totalAmount - total in INR
 * @param {number[]} activeMemberIds - user IDs active on expense date
 * @param {Array}  splits - client-provided split detail (for non-equal types)
 * @returns {Array} [{ user_id, share_amount, share_raw }]
 */
function computeSplits(splitType, totalAmount, activeMemberIds, splits) {
  const total = parseFloat(totalAmount);
  if (isNaN(total) || total <= 0) throw new Error('Amount must be a positive number');

  switch (splitType) {
    case 'equal':
      return equalSplit(total, activeMemberIds);
    case 'exact':
      return exactSplit(total, splits);
    case 'percent':
      return percentSplit(total, splits);
    case 'shares':
      return sharesSplit(total, splits);
    default:
      throw new Error(`Unknown split type: ${splitType}`);
  }
}

function equalSplit(total, memberIds) {
  if (!memberIds || memberIds.length === 0) throw new Error('No active members for equal split');
  const n = memberIds.length;
  const base = Math.floor((total / n) * 100) / 100; // truncate to 2dp
  const remainder = Math.round((total - base * n) * 100) / 100;
  return memberIds.map((uid, i) => ({
    user_id: uid,
    share_amount: i === 0 ? Math.round((base + remainder) * 100) / 100 : base,
    share_raw: null
  }));
}

function exactSplit(total, splits) {
  if (!splits || splits.length === 0) throw new Error('Exact split requires per-person amounts');
  const sum = splits.reduce((acc, s) => acc + parseFloat(s.amount || 0), 0);
  if (Math.abs(sum - total) > 0.02) {
    throw new Error(`Exact split amounts (${sum.toFixed(2)}) do not sum to total (${total.toFixed(2)})`);
  }
  return splits.map(s => ({
    user_id: s.user_id,
    share_amount: parseFloat(s.amount),
    share_raw: String(s.amount)
  }));
}

function percentSplit(total, splits) {
  if (!splits || splits.length === 0) throw new Error('Percent split requires per-person percentages');
  const sumPct = splits.reduce((acc, s) => acc + parseFloat(s.percent || 0), 0);
  if (Math.abs(sumPct - 100) > 0.01) {
    throw new Error(`Percentages must sum to 100 (got ${sumPct.toFixed(2)})`);
  }
  const computed = splits.map(s => ({
    user_id: s.user_id,
    share_amount: Math.round((total * parseFloat(s.percent) / 100) * 100) / 100,
    share_raw: String(s.percent) + '%'
  }));
  // Fix rounding drift on last element
  const drift = Math.round((total - computed.reduce((a, c) => a + c.share_amount, 0)) * 100) / 100;
  if (computed.length > 0) computed[computed.length - 1].share_amount = Math.round((computed[computed.length - 1].share_amount + drift) * 100) / 100;
  return computed;
}

function sharesSplit(total, splits) {
  if (!splits || splits.length === 0) throw new Error('Shares split requires per-person share counts');
  const totalShares = splits.reduce((acc, s) => acc + parseFloat(s.shares || 0), 0);
  if (totalShares <= 0) throw new Error('Total shares must be greater than zero');
  const computed = splits.map(s => ({
    user_id: s.user_id,
    share_amount: Math.round((total * parseFloat(s.shares) / totalShares) * 100) / 100,
    share_raw: String(s.shares) + ' shares'
  }));
  // Fix rounding drift
  const drift = Math.round((total - computed.reduce((a, c) => a + c.share_amount, 0)) * 100) / 100;
  if (computed.length > 0) computed[computed.length - 1].share_amount = Math.round((computed[computed.length - 1].share_amount + drift) * 100) / 100;
  return computed;
}

module.exports = { computeSplits };
