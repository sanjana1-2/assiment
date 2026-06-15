# AI Usage & Collaboration

This document outlines how AI (Antigravity/Claude 3.5 Sonnet) was used during the development of the Assicom Shared Expenses App.

## AI Tools Used
- **Antigravity (Google DeepMind)**: Used as the primary pair-programming agent within the IDE.
- **Claude 3.5 Sonnet / Gemini 1.5 Pro**: Underlying models driving the agent's code generation.

## Key Prompts & Architecture Planning

Instead of asking the AI to "build the app," the collaboration started with defining the domain model and edge cases based on the flatmates' specific requirements.

**Key planning prompts:**
> "I have a CSV with 12 deliberate data problems. Meera wants to approve any deletions or modifications. How should we architect the database to handle an interactive import instead of a blind insert?"

> "Sam moved in mid-April. If we split a March electricity bill 'equally', Sam shouldn't be included. How do we structure the `groups` and `expenses` tables to support time-bounded membership?"

> "Rohan wants to see exactly which expenses make up his balance. Aisha wants a single number. Write a balance engine that computes a net balance, simplifies debts, but also provides a full trace of individual expense contributions for Rohan."

## Where the AI Got It Wrong (And How It Was Fixed)

As the engineer of record, I reviewed every line of code the AI produced. Here are three specific instances where the AI generated flawed logic that I had to catch and rewrite:

### 1. The "Equal Split" Rounding Drift
**The AI's original approach**:
```javascript
// AI's initial split engine code for 'equal' splits
const share = Math.round((totalAmount / members.length) * 100) / 100;
return members.map(uid => ({ user_id: uid, share_amount: share }));
```
**The problem**: If an expense is ₹100.00 split 3 ways, the AI assigned ₹33.33 to everyone. The sum is ₹99.99. A penny is lost, which violates accounting principles and would cause balances to permanently drift.
**The fix**: I rewrote the engine to compute the base share and assign the exact remainder to the first person in the array.
```javascript
// Corrected logic in server/utils/splitEngine.js
const base = Math.floor((total / n) * 100) / 100;
const remainder = Math.round((total - base * n) * 100) / 100;
return memberIds.map((uid, i) => ({
  user_id: uid,
  share_amount: i === 0 ? Math.round((base + remainder) * 100) / 100 : base
}));
```

### 2. Time-Bounded Membership in the Balance Engine
**The AI's original approach**:
When computing balances, the AI initially queried `SELECT * FROM expenses WHERE group_id = X` and matched it against the current members of the group.
**The problem**: This completely ignored Sam's requirement. If Sam joined in April, he shouldn't owe money for March, but the AI's balance engine was applying his debt retroactively if he was a current member.
**The fix**: I moved the membership logic to the *split calculation* phase at the moment the expense is created or imported, not at the balance aggregation phase. 
```javascript
// Corrected query in server/routes/expenses.js
const activeMembers = db.prepare(`
  SELECT user_id FROM group_memberships
  WHERE group_id = ? AND joined_at <= ? AND (left_at IS NULL OR left_at >= ?)
`).all(group_id, date, date);
```
The balance engine (`computeRawBalances`) now only aggregates rows from `expense_splits`. If Sam wasn't active on the date, he never gets a row in `expense_splits`.

### 3. CSV Import Anomaly Severity
**The AI's original approach**:
During the importer scaffolding, the AI classified `MEMBER_NOT_ACTIVE` (expense dated after a member left) as an `error`, which blocked the entire row from being imported.
**The problem**: Meera left in March, but what if Priya paid for Meera's dinner in February, and Priya only got around to logging the expense in the app in April? The CSV date might be February, but if Priya typed April by mistake, we shouldn't hard-block it.
**The fix**: I downgraded this anomaly from `error` to `warn` in `server/utils/anomalyDetector.js`. This surfaces the issue to the user, who can then decide whether to exclude Meera from the split or correct the date, rather than dropping the row entirely.
