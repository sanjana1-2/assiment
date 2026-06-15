/**
 * currencyConverter.js
 *
 * Decision: We use hardcoded exchange rates pinned to specific months.
 * Rationale: The import report must be deterministic and auditable.
 * A live API would produce different results each run, making the report
 * unreproducible. The trip was in April 2024 — we use the approximate
 * mid-market rate for that period.
 *
 * Known rates (expandable):
 *  USD → INR: 83.50 (April 2024 approximate mid-market)
 *  EUR → INR: 89.80 (April 2024 approximate)
 */

const RATES = {
  USD: 83.50,
  EUR: 89.80,
  GBP: 105.20,
  INR: 1.0,
  RS: 1.0,   // common CSV misspelling
  '₹': 1.0,
  '$': 83.50,
  '€': 89.80,
  '£': 105.20,
};

/**
 * Parse a raw amount string from CSV and convert to INR.
 * Returns { amountINR, originalAmount, originalCurrency, exchangeRate, wasConverted, note }
 */
function parseAndConvert(rawAmount) {
  if (rawAmount === null || rawAmount === undefined) {
    return null;
  }

  let str = String(rawAmount).trim();

  // Remove thousands separators (commas in numbers like 1,500)
  // But only when commas appear as digit separators, not decimal
  str = str.replace(/(\d),(\d{3})/g, '$1$2');

  // Detect currency symbol prefix or suffix
  let detectedCurrency = 'INR';
  const symbolMap = [
    { sym: '$', cur: 'USD' },
    { sym: '€', cur: 'EUR' },
    { sym: '£', cur: 'GBP' },
    { sym: '₹', cur: 'INR' },
    { sym: 'USD', cur: 'USD' },
    { sym: 'EUR', cur: 'EUR' },
    { sym: 'GBP', cur: 'GBP' },
    { sym: 'INR', cur: 'INR' },
    { sym: 'RS', cur: 'INR' },
    { sym: 'Rs', cur: 'INR' },
    { sym: 'rs', cur: 'INR' },
  ];

  for (const { sym, cur } of symbolMap) {
    if (str.includes(sym)) {
      detectedCurrency = cur;
      str = str.replace(new RegExp(sym.replace('$', '\\$').replace('₹', '₹'), 'g'), '').trim();
      break;
    }
  }

  const numericValue = parseFloat(str);
  if (isNaN(numericValue)) {
    return { error: `Cannot parse amount: "${rawAmount}"` };
  }

  const rate = RATES[detectedCurrency] || 1.0;
  const amountINR = Math.round(numericValue * rate * 100) / 100;
  const wasConverted = detectedCurrency !== 'INR' && rate !== 1.0;

  return {
    amountINR,
    originalAmount: numericValue,
    originalCurrency: detectedCurrency,
    exchangeRate: rate,
    wasConverted,
    note: wasConverted
      ? `Converted ${detectedCurrency} ${numericValue} → ₹${amountINR} at rate ${rate}`
      : null
  };
}

module.exports = { parseAndConvert, RATES };
