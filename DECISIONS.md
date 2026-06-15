# Engineering & Product Decisions

## 1. Handling Currency (USD trip)
**Decision**: Use hardcoded exchange rates for known currencies pinned to the trip dates.
**Rationale**: Priya pointed out the USD to INR conversion error. Calling a live API during CSV import would mean the import result is non-deterministic (doing the import today yields a different result than doing it next month). By hardcoding rates relevant to the time of the trip (e.g., $1 = ₹83.50), the import report is reproducible, auditable, and prevents unexpected balance drifts over time.

## 2. Time-Bounded Memberships
**Decision**: Add `joined_at` and `left_at` fields to `group_memberships`.
**Rationale**: Sam complained about paying for electricity from March when he moved in during April. By default, when an expense is split "equally", the backend queries the database for members who were active *on the date of the expense*. Sam is automatically excluded from March expenses. Meera (left end of March) is excluded from April expenses.

## 3. CSV Import Process (Anomaly Handling)
**Decision**: The importer does not write straight to the `expenses` table. It writes to staging tables (`import_sessions`, `import_staged_rows`, `import_anomalies`).
**Rationale**: Meera specifically requested that she "want[s] to approve anything the app deletes or changes." A silent import that drops rows or changes amounts violates this requirement. The import process is interactive:
1. File uploaded and parsed.
2. Anomaly detector runs across all rows.
3. User sees a dashboard of errors and warnings.
4. User clicks "Approve" or "Reject Row" for every anomaly.
5. Only upon final confirmation are rows transferred to the real `expenses` table.

## 4. Balance Calculation Algorithm
**Decision**: Net balances are calculated on-the-fly, followed by a greedy debt-simplification algorithm.
**Rationale**: Aisha just wants "one number per person." The engine sums everything a person paid, subtracts everything they owe, and produces a net balance. The greedy algorithm then matches the biggest creditors to the biggest debtors, minimizing the total number of physical transfers required.

## 5. Traceability of Balances
**Decision**: Build an `Expense Breakdown` view for every user's net balance.
**Rationale**: Rohan hates magic numbers. When you click a user's net balance, the backend runs a query that retrieves *every single expense* where that user either paid or owed a split, showing exactly how the final +₹2,300 was reached.

## 6. Database Selection
**Decision**: SQLite (`better-sqlite3`).
**Rationale**: The requirement was "relational DBs only". For a 2-day build, spinning up Postgres adds unnecessary friction. SQLite is fully relational, enforces foreign keys, supports transactions for complex splits, and requires zero infrastructure. The database is checked into `.gitignore` but created automatically on first boot.

## 7. Frontend Framework
**Decision**: React (Vite) + Vanilla CSS.
**Rationale**: Faster iteration than Next.js for a purely client-side SPA. Decided against Tailwind CSS or Material UI to demonstrate ability to build a cohesive, bespoke design system from scratch (`index.css` contains all design tokens).
