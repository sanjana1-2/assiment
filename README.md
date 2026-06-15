# Assicom — Shared Expenses App

Assicom is a full-stack shared expenses application built to handle messy, real-world flatmate expenses. It ingests legacy data, handles time-bounded group memberships, computes multi-currency expenses, and provides exact traceability for every calculated balance.

## Features

- **Time-Bounded Membership**: Members can join and leave groups. An expense split defaults to only including members who were active on the exact date of the expense (Sam's requirement).
- **Exact Balance Traceability**: A dedicated "Balances" page shows exactly which expenses (and their specific splits) contribute to any user's net balance (Rohan's requirement).
- **Multi-Currency Support**: USD, EUR, and GBP expenses are supported with hardcoded exchange rates (reproducibility) to prevent assuming all expenses are in INR (Priya's requirement).
- **Simplified Settlements**: Balances are calculated greedily to suggest the minimum number of transactions needed to settle all debts (Aisha's requirement).
- **Rigorous Data Importer**: Imports legacy CSVs while detecting 12+ anomaly types. Every single anomaly is presented to the user for explicit approval, rejection, or modification before it touches the database (Meera's requirement).

## Tech Stack

- **Backend**: Node.js + Express
- **Database**: SQLite (`better-sqlite3`) — Zero setup, relational, file-based
- **Frontend**: React (Vite) + React Router
- **Styling**: Vanilla CSS (Custom Design System, no external component libraries)

## Setup Instructions

### 1. Install Dependencies
```bash
# Server
cd server
npm install

# Client
cd ../client
npm install
```

### 2. Run the App
You will need two terminal windows:

**Terminal 1 (Backend API):**
```bash
cd server
npm run dev
```
The server will start on `http://localhost:5000` and automatically create the SQLite database file (`server/data/assicom.db`) on its first run.

**Terminal 2 (Frontend Client):**
```bash
cd client
npm run dev
```
The React app will start on `http://localhost:5173`. Open this URL in your browser.

## AI Usage

See `AI_USAGE.md` for details on how AI was used during the development of this project.

## Project Structure
- `SCOPE.md` — Anomaly detection logic and DB Schema.
- `DECISIONS.md` — Key engineering and product decisions.
