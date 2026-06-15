/**
 * anomalyDetector.js
 *
 * Runs every parsed CSV row through a series of detection checks.
 * Each check returns zero or more anomaly objects.
 *
 * An anomaly has:
 *   { row_number, anomaly_type, severity, description, suggested_action }
 *
 * Severities:
 *   'error' — row cannot be imported without user action
 *   'warn'  — row can be imported but user should review
 *   'info'  — informational, auto-resolved
 *
 * Known anomaly types (mapped to the 12+ CSV problems):
 *   MISSING_REQUIRED_FIELD
 *   AMOUNT_FORMAT_ERROR
 *   NEGATIVE_AMOUNT
 *   INVALID_DATE
 *   FUTURE_DATE
 *   UNKNOWN_CURRENCY
 *   CURRENCY_ASSUMPTION (USD treated as INR in original)
 *   DUPLICATE_ROW
 *   SETTLEMENT_AS_EXPENSE
 *   UNKNOWN_MEMBER
 *   MEMBER_NOT_ACTIVE
 *   NEW_MEMBER_BACKDATED
 *   SPLIT_SUM_MISMATCH
 *   INCONSISTENT_SPLIT_TYPE
 *   AMOUNT_FORMAT_CLEANED
 */

const { parseAndConvert } = require('./currencyConverter');

const KNOWN_SPLIT_TYPES = ['equal', 'exact', 'percent', 'shares', 'equally', 'evenly', 'percentage', 'share'];
const SETTLEMENT_KEYWORDS = ['settlement', 'settle', 'payment', 'paid back', 'repay', 'reimburse', 'transfer', 'clearing'];
const TODAY = new Date().toISOString().slice(0, 10);

/**
 * Main entry point: detect all anomalies in a single parsed row.
 * @param {Object} row - Parsed CSV row (raw strings)
 * @param {number} rowNumber
 * @param {Object} context - { members, allRows, seenRows }
 * @returns {{ anomalies: [], parsed: {} }}
 */
function detectAnomalies(row, rowNumber, context) {
  const anomalies = [];
  const parsed = {};

  // 1. Missing required fields
  const requiredFields = detectMissingFields(row, rowNumber);
  anomalies.push(...requiredFields.anomalies);
  if (requiredFields.anomalies.some(a => a.severity === 'error')) {
    return { anomalies, parsed: null };
  }

  // 2. Amount parsing + currency detection
  const amountResult = detectAmountIssues(row, rowNumber);
  anomalies.push(...amountResult.anomalies);
  if (amountResult.parsed) Object.assign(parsed, amountResult.parsed);

  // 3. Negative amount
  if (amountResult.parsed && amountResult.parsed.amountINR < 0) {
    anomalies.push({
      row_number: rowNumber,
      anomaly_type: 'NEGATIVE_AMOUNT',
      severity: 'warn',
      description: `Amount is negative (${amountResult.parsed.originalAmount}). Could be a refund or data error.`,
      suggested_action: 'Treat as refund (reverse split) or reject row'
    });
  }

  // 4. Date validation
  const dateResult = detectDateIssues(row, rowNumber);
  anomalies.push(...dateResult.anomalies);
  if (dateResult.parsed) Object.assign(parsed, dateResult.parsed);

  // 5. Settlement masquerading as expense
  const settlementCheck = detectSettlement(row, rowNumber);
  anomalies.push(...settlementCheck.anomalies);
  if (settlementCheck.isSettlement) parsed.likely_settlement = true;

  // 6. Member validation
  const memberResult = detectMemberIssues(row, rowNumber, context, parsed.date);
  anomalies.push(...memberResult.anomalies);
  if (memberResult.parsed) Object.assign(parsed, memberResult.parsed);

  // 7. Duplicate detection
  const dupResult = detectDuplicate(row, rowNumber, context);
  anomalies.push(...dupResult.anomalies);

  // 8. Split type validation
  const splitResult = detectSplitTypeIssues(row, rowNumber);
  anomalies.push(...splitResult.anomalies);
  if (splitResult.parsed) Object.assign(parsed, splitResult.parsed);

  return { anomalies, parsed };
}

function detectMissingFields(row, rowNumber) {
  const anomalies = [];
  const description = row.description || row.Description || row.DESCRIPTION || row.name || row.Name;
  const amount = row.amount || row.Amount || row.AMOUNT;
  const date = row.date || row.Date || row.DATE;
  const paidBy = row.paid_by || row['paid by'] || row['Paid By'] || row.paidBy || row.PaidBy;

  if (!description || String(description).trim() === '') {
    anomalies.push({
      row_number: rowNumber, anomaly_type: 'MISSING_REQUIRED_FIELD', severity: 'error',
      description: 'Row has no description/name field.',
      suggested_action: 'Reject row or provide a description'
    });
  }
  if (!amount || String(amount).trim() === '') {
    anomalies.push({
      row_number: rowNumber, anomaly_type: 'MISSING_REQUIRED_FIELD', severity: 'error',
      description: 'Row has no amount field.',
      suggested_action: 'Reject row'
    });
  }
  if (!date || String(date).trim() === '') {
    anomalies.push({
      row_number: rowNumber, anomaly_type: 'MISSING_REQUIRED_FIELD', severity: 'error',
      description: 'Row has no date field.',
      suggested_action: 'Reject row or assign manually'
    });
  }
  if (!paidBy || String(paidBy).trim() === '') {
    anomalies.push({
      row_number: rowNumber, anomaly_type: 'MISSING_REQUIRED_FIELD', severity: 'error',
      description: 'Row has no paid_by field.',
      suggested_action: 'Reject row or assign manually'
    });
  }
  return { anomalies };
}

function detectAmountIssues(row, rowNumber) {
  const anomalies = [];
  const raw = row.amount || row.Amount || row.AMOUNT || '';
  const str = String(raw).trim();

  // Check for comma-formatted numbers (cleaned automatically)
  const hasCommaFormatting = /^\d{1,3}(,\d{3})*(\.\d+)?$/.test(str);
  if (hasCommaFormatting) {
    anomalies.push({
      row_number: rowNumber, anomaly_type: 'AMOUNT_FORMAT_CLEANED', severity: 'info',
      description: `Amount "${str}" has comma thousand-separators — cleaned automatically.`,
      suggested_action: 'Auto-approved'
    });
  }

  const result = parseAndConvert(str);

  if (!result || result.error) {
    anomalies.push({
      row_number: rowNumber, anomaly_type: 'AMOUNT_FORMAT_ERROR', severity: 'error',
      description: `Cannot parse amount: "${str}". ${result?.error || ''}`,
      suggested_action: 'Reject row or correct amount'
    });
    return { anomalies, parsed: null };
  }

  if (result.wasConverted) {
    anomalies.push({
      row_number: rowNumber, anomaly_type: 'UNKNOWN_CURRENCY', severity: 'warn',
      description: `Amount appears to be in ${result.originalCurrency} (${str}). ${result.note}`,
      suggested_action: `Accept conversion at rate ${result.exchangeRate}, or reject`
    });
  } else {
    // Check if it might be USD assumed as INR (no symbol, but context suggests trip expense)
    // This will be cross-checked with date context in the import route
  }

  return { anomalies, parsed: result };
}

function detectDateIssues(row, rowNumber) {
  const anomalies = [];
  const raw = row.date || row.Date || row.DATE || '';
  const str = String(raw).trim();

  // Try to parse date
  let parsed = null;
  const formats = [
    // ISO: 2024-04-15
    str.match(/^(\d{4})-(\d{2})-(\d{2})$/) && str,
    // DD/MM/YYYY
    str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/) && `${str.slice(6)}-${str.slice(3,5)}-${str.slice(0,2)}`,
    // MM/DD/YYYY
    str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/) && `${str.slice(6)}-${str.slice(0,2)}-${str.slice(3,5)}`,
    // DD-MM-YYYY
    str.match(/^(\d{2})-(\d{2})-(\d{4})$/) && `${str.slice(6)}-${str.slice(3,5)}-${str.slice(0,2)}`,
  ].filter(Boolean);

  for (const candidate of formats) {
    const d = new Date(candidate);
    if (!isNaN(d.getTime())) {
      parsed = candidate;
      break;
    }
  }

  if (!parsed) {
    // Try a more general parse
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      parsed = d.toISOString().slice(0, 10);
    } else {
      anomalies.push({
        row_number: rowNumber, anomaly_type: 'INVALID_DATE', severity: 'error',
        description: `Cannot parse date: "${str}".`,
        suggested_action: 'Reject row or correct date'
      });
      return { anomalies, parsed: null };
    }
  }

  if (parsed > TODAY) {
    anomalies.push({
      row_number: rowNumber, anomaly_type: 'FUTURE_DATE', severity: 'warn',
      description: `Expense date ${parsed} is in the future.`,
      suggested_action: 'Review — may be a planned expense or data error'
    });
  }

  return { anomalies, parsed: { date: parsed } };
}

function detectSettlement(row, rowNumber) {
  const anomalies = [];
  const desc = String(row.description || row.Description || row.name || '').toLowerCase();
  const isSettlement = SETTLEMENT_KEYWORDS.some(kw => desc.includes(kw));

  if (isSettlement) {
    anomalies.push({
      row_number: rowNumber, anomaly_type: 'SETTLEMENT_AS_EXPENSE', severity: 'warn',
      description: `Row "${desc}" looks like a settlement/payment, not an expense. Settlements should be recorded separately.`,
      suggested_action: 'Move to settlements table or reject as expense'
    });
  }
  return { anomalies, isSettlement };
}

function detectMemberIssues(row, rowNumber, context, date) {
  const anomalies = [];
  const { members } = context;
  if (!members) return { anomalies };

  const paidByRaw = String(row.paid_by || row['paid by'] || row['Paid By'] || row.paidBy || '').trim();
  const memberNames = members.map(m => m.name.toLowerCase());
  const memberMap = {};
  for (const m of members) memberMap[m.name.toLowerCase()] = m;

  // Check paid_by
  if (paidByRaw && !memberNames.includes(paidByRaw.toLowerCase())) {
    // fuzzy: check if substring
    const fuzzyMatch = members.find(m =>
      m.name.toLowerCase().includes(paidByRaw.toLowerCase()) ||
      paidByRaw.toLowerCase().includes(m.name.toLowerCase())
    );
    if (!fuzzyMatch) {
      anomalies.push({
        row_number: rowNumber, anomaly_type: 'UNKNOWN_MEMBER', severity: 'error',
        description: `Paid-by person "${paidByRaw}" is not a known member. Known: ${members.map(m => m.name).join(', ')}`,
        suggested_action: 'Map to existing member or create new user'
      });
    } else {
      anomalies.push({
        row_number: rowNumber, anomaly_type: 'UNKNOWN_MEMBER', severity: 'warn',
        description: `"${paidByRaw}" fuzzy-matched to "${fuzzyMatch.name}". Confirm this is correct.`,
        suggested_action: `Accept as "${fuzzyMatch.name}" or reject`
      });
    }
  }

  // Check membership date bounds if date is available
  if (date && paidByRaw) {
    const member = memberMap[paidByRaw.toLowerCase()];
    if (member) {
      if (member.joined_at && date < member.joined_at) {
        anomalies.push({
          row_number: rowNumber, anomaly_type: 'NEW_MEMBER_BACKDATED', severity: 'warn',
          description: `Expense date ${date} is before ${paidByRaw}'s join date (${member.joined_at}).`,
          suggested_action: 'Exclude this member from split or reject row'
        });
      }
      if (member.left_at && date > member.left_at) {
        anomalies.push({
          row_number: rowNumber, anomaly_type: 'MEMBER_NOT_ACTIVE', severity: 'warn',
          description: `${paidByRaw} left on ${member.left_at} but expense is dated ${date}.`,
          suggested_action: 'Exclude from split or reject row'
        });
      }
    }
  }

  return { anomalies, parsed: { paid_by_raw: paidByRaw } };
}

function detectDuplicate(row, rowNumber, context) {
  const anomalies = [];
  const { seenRows } = context;
  if (!seenRows) return { anomalies };

  const desc = String(row.description || row.Description || '').trim().toLowerCase();
  const amount = String(row.amount || row.Amount || '').trim();
  const date = String(row.date || row.Date || '').trim();
  const paidBy = String(row.paid_by || row['paid by'] || row['Paid By'] || '').trim().toLowerCase();

  const key = `${desc}|${amount}|${date}|${paidBy}`;

  if (seenRows.has(key)) {
    anomalies.push({
      row_number: rowNumber, anomaly_type: 'DUPLICATE_ROW', severity: 'warn',
      description: `Row appears to be a duplicate (same description, amount, date, payer as row ${seenRows.get(key)}).`,
      suggested_action: 'Skip duplicate or keep both if intentional'
    });
  } else {
    seenRows.set(key, rowNumber);
  }

  return { anomalies };
}

function detectSplitTypeIssues(row, rowNumber) {
  const anomalies = [];
  const raw = String(row.split_type || row['split type'] || row['Split Type'] || row.splitType || 'equal').trim().toLowerCase();

  const normalized = {
    'equal': 'equal', 'equally': 'equal', 'evenly': 'equal', 'even': 'equal',
    'exact': 'exact', 'exact amount': 'exact', 'fixed': 'exact',
    'percent': 'percent', 'percentage': 'percent', '%': 'percent',
    'shares': 'shares', 'share': 'shares', 'ratio': 'shares'
  }[raw];

  if (!normalized) {
    anomalies.push({
      row_number: rowNumber, anomaly_type: 'INCONSISTENT_SPLIT_TYPE', severity: 'warn',
      description: `Unknown split type: "${raw}". Defaulting to "equal".`,
      suggested_action: 'Accept as "equal" or reject'
    });
  }

  return { anomalies, parsed: { split_type: normalized || 'equal', split_type_raw: raw } };
}

module.exports = { detectAnomalies };
