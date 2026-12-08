# SmartSpend

SmartSpend is a responsive personal finance tracker built with HTML, Bootstrap, vanilla JavaScript, Node.js, Express, MySQL, and Chart.js. Financial records are stored in MySQL and scoped to the signed-in user.

## What’s included

- Session-based registration, sign-in, sign-out, and optional email password recovery
- Income, expense, loan, EMI-payment, savings-goal, and monthly-budget management
- Dashboard summaries with daily, weekly, monthly, and yearly filters
- Month-to-month charts, category spending charts, savings calculations, and recent activity
- Budget alerts at 80% and when a limit is exceeded
- Personalized spending suggestions based on recorded transactions, budgets, income, and EMI payments
- Monthly CSV reports
- Responsive sidebar layout for desktop and mobile

## Requirements

- Node.js 18 or later and npm
- MySQL 8.0 or a compatible MySQL service

On Windows, install the current Node.js LTS release from [nodejs.org](https://nodejs.org), then reopen the VS Code terminal and verify `node --version` and `npm --version`.

## Run locally in VS Code

1. Open this folder in VS Code.
2. Create a MySQL database and a restricted application user. For example, sign in to MySQL as an administrator and run:

   ```sql
   CREATE DATABASE smartspend_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'smartspend_app'@'localhost' IDENTIFIED BY 'choose-a-strong-password';
   GRANT SELECT, INSERT, UPDATE, DELETE
     ON smartspend_db.* TO 'smartspend_app'@'localhost';
   FLUSH PRIVILEGES;
   ```

3. Import the schema (from PowerShell in this project folder):

   ```powershell
   Get-Content .\database\schema.sql | mysql -u root -p
   ```

   If your MySQL client is not on `PATH`, run the `mysql` client from its installation folder or import `database/schema.sql` with MySQL Workbench.

4. Copy `.env.example` to `.env` and set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME`. Use the database credentials created above. Set `SESSION_SECRET` to a long, random value.
5. Install packages and start the application:

   ```powershell
   npm install
   npm run dev
   ```

   Or use `npm start` for a normal server start. Open <http://localhost:3000>. The API health check is at <http://localhost:3000/api/health>.

The application does not seed fake financial data. Create an account and add your own records to populate the dashboard and reports.

## Password recovery email (optional)

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` in `.env` to enable password reset emails. The application stores only a hash of each reset token and expires tokens after one hour. Without SMTP configuration, the recovery form reports that email delivery is unavailable.

## API overview

All finance and profile endpoints require a signed-in session. The session cookie is HTTP-only and stored in MySQL.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Create an account |
| POST | `/api/auth/login` | Sign in |
| GET | `/api/auth/me` | Check the current session |
| POST | `/api/auth/logout` | Sign out |
| POST | `/api/auth/forgot-password` | Request an email reset link |
| POST | `/api/auth/reset-password` | Set a password with a valid reset token |
| GET/POST | `/api/finance/income` | List or add income |
| GET/POST | `/api/finance/expenses` | List or add expenses |
| GET/POST | `/api/finance/loans` | List or add loans |
| GET/POST | `/api/finance/savings` | List or add savings goals |
| GET/POST | `/api/finance/budgets` | List or save category budgets |
| PUT/DELETE | `/api/finance/:resource/:id` | Update or remove an owned record |
| GET/POST | `/api/finance/payments` | List or record EMI payments |
| GET | `/api/finance/dashboard?range=day\|week\|month\|year` | Summary, charts, and recent activity |
| GET | `/api/finance/suggestions` | Data-derived suggestions and budget alerts |
| GET | `/api/finance/reports` | Monthly and category report data |
| PUT | `/api/settings/profile` | Update the account name |

Amounts use `DECIMAL` columns in MySQL. Dashboard savings are calculated as **income − expenses − paid EMI payments** for the selected period; EMI payments are not added to expenses. Records are queried and changed with the authenticated user ID, and values are passed to parameterized SQL statements.

## Deploy to Render

Render does not currently offer a managed MySQL database. Use an external managed MySQL provider reachable from your Render service, and allowlist the service’s outbound IPs if your database provider requires it.

1. Push this project to a Git provider and create a Render **Web Service** from the repository.
2. Choose the Node runtime. Use build command `npm install` and start command `npm start`.
3. Set the environment variables listed below in Render. Set `NODE_ENV=production`, `SESSION_SECRET` to a generated secret of at least 32 characters, `APP_URL` to the public Render URL, and `DB_SSL=true` when required by the database provider.
4. Run `database/schema.sql` against the cloud database before opening the site.
5. Configure SMTP variables if password recovery is required.

`render.yaml` is provided as a starting point. Add the actual database host and credentials as secret environment values in the Render dashboard.

## Deploy to Railway

1. Create a Railway project and deploy this repository as a Node.js service.
2. Attach a MySQL service if available in your Railway account, or provide credentials for a compatible external MySQL provider. The web service and database must be able to connect over the network.
3. Set the environment variables below in the web service. Railway supplies `PORT`; set `NODE_ENV=production`, `SESSION_SECRET`, `APP_URL`, and your MySQL connection values. Set `DB_SSL=true` if required by your provider.
4. Import `database/schema.sql` into the MySQL database and redeploy if needed.
5. Railway detects `npm start` from `package.json`; the provided `railway.json` sets the health-check path to `/api/health`.

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `PORT` | No | Defaults to `3000`; deployment platforms usually set it |
| `NODE_ENV` | No | Use `production` when deployed |
| `APP_URL` | For email links | Public application URL |
| `SESSION_SECRET` | Yes in production | At least 32 random characters in production |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Yes | MySQL connection details |
| `DB_CONNECTION_LIMIT` | No | Defaults to `10` |
| `DB_SSL` | No | Set `true` when the cloud database requires TLS |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Optional | Required to send password reset emails |

## Project layout

```text
backend/
  config/db.js
  controllers/
  middleware/
  models/
  routes/
  server.js
database/schema.sql
frontend/
  css/
  js/
  *.html
.env.example
package.json
```

## Validation

Run `npm run check` to check the backend and frontend JavaScript syntax. A live database is required to exercise registration, finance APIs, and session persistence end to end.
