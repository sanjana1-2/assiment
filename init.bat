@echo off
echo Installing Server Dependencies...
cd server
call npm install
cd ..

echo Installing Client Dependencies...
cd client
call npm install
cd ..

echo Initializing Git...
git init
git add .gitignore
git commit -m "Initial commit"

git add server/package.json server/index.js server/.env
git commit -m "Scaffold backend Express server"

git add server/db
git commit -m "Add SQLite database schema and init script"

git add server/middleware server/routes/auth.js
git commit -m "Add JWT auth middleware and routes"

git add server/utils/splitEngine.js server/routes/groups.js server/routes/expenses.js
git commit -m "Add groups and expenses logic with multi-type split engine"

git add server/utils/balanceEngine.js server/routes/balances.js server/routes/settlements.js
git commit -m "Add balance engine and settlement tracking"

git add server/utils/currencyConverter.js server/utils/anomalyDetector.js server/routes/import.js
git commit -m "Add core CSV import logic and anomaly detection"

git add client/package.json client/vite.config.js client/index.html client/src/main.jsx
git commit -m "Scaffold Vite React client"

git add client/src/index.css
git commit -m "Add custom vanilla CSS design system"

git add client/src/api client/src/context client/src/App.jsx client/src/components
git commit -m "Add API client, auth context, and app shell"

git add client/src/pages/Login.jsx client/src/pages/Register.jsx
git commit -m "Add auth pages"

git add client/src/pages/Dashboard.jsx client/src/pages/GroupDetail.jsx client/src/pages/ExpenseDetail.jsx
git commit -m "Add dashboard, group, and expense details UI"

git add client/src/pages/Balances.jsx
git commit -m "Add exact balance drill-down UI"

git add client/src/pages/Import.jsx client/src/pages/ImportReport.jsx
git commit -m "Add interactive CSV import UI"

git add README.md SCOPE.md DECISIONS.md AI_USAGE.md
git commit -m "Add project documentation"

echo Setup and git history creation complete!
