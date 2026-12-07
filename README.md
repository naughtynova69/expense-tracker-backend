# Expense Tracker — Backend API

REST API for the Full-Stack Expense Tracker built with **Node.js**, **Express**, and **PostgreSQL** (`pg` with parameterized SQL queries and connection pooling).

## Live Deployment
- **Live API Base URL:** https://expense-tracker-backend-6s18.onrender.com
- **Health Check:** https://expense-tracker-backend-6s18.onrender.com/api/health
- **Live Frontend URL:** https://expense-tracker-frontend-three-taupe.vercel.app
- **Frontend Repository:** https://github.com/naughtynova69/expense-tracker-frontend

## Tech Stack
- **Runtime & Framework:** Node.js (ESM), Express 4
- **Database:** PostgreSQL (hosted on Neon) using `pg` connection pooling (`writePool` / optional `readPool`)
- **Authentication:** JWT (`jsonwebtoken`) + salted password hashing (`bcryptjs`)
- **Validation & Security:** `zod`, `helmet`, explicit `cors` origin allowlist

## Database Schema
Defined in [src/db/schema.sql](src/db/schema.sql):
- **`users`**: `id`, `name`, `email (UNIQUE)`, `password_hash`, `created_at`
- **`expenses`**: `id`, `user_id (FK -> users.id ON DELETE CASCADE)`, `title`, `amount NUMERIC(10,2) CHECK (amount > 0)`, `type ('expense' | 'income', DEFAULT 'expense')`, `category`, `expense_date`, `notes`, `created_at`, `updated_at`
- **`goals`**: `id`, `user_id (FK -> users.id ON DELETE CASCADE)`, `title`, `target_amount NUMERIC(10,2)`, `current_amount NUMERIC(10,2)`, `target_date DATE`, `icon`, `created_at`, `updated_at`
- **`budgets`**: `id`, `user_id (FK -> users.id ON DELETE CASCADE)`, `category`, `limit_amount NUMERIC(10,2)`, `created_at`, `updated_at`, `UNIQUE (user_id, category)`
- **Indexes**:
  - `idx_expenses_user_date (user_id, expense_date DESC)` — index-backed monthly range queries & newest-first listing
  - `idx_expenses_user_category (user_id, category)` — fast category filtering & summaries
  - `idx_expenses_user_type_date (user_id, type, expense_date DESC)` — income vs. expense filtering & monthly summary deltas
  - `idx_goals_user (user_id)` — fast per-user goal retrieval

## Local Setup

```bash
git clone <your-backend-repo-url>
cd expense-tracker-backend
npm install
cp .env.example .env
```

Fill in `.env` (or `.env.local` if using Neon CLI):
```env
PORT=5000
NODE_ENV=development
DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
DATABASE_SSL=true
JWT_SECRET=your-long-random-secret
JWT_EXPIRES_IN=7d
CORS_ORIGIN=http://localhost:5173
```

Apply the PostgreSQL schema and start the server:
```bash
npm run db:migrate
npm run dev
```

## API Endpoints

All `/api/expenses/*`, `/api/goals/*`, `/api/budgets/*`, and `/api/auth/me` endpoints require the header:
`Authorization: Bearer <jwt_token>`

| Method | Endpoint | Auth | Description | Status Codes |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/health` | No | Verifies API and PostgreSQL connectivity | `200`, `500` |
| `POST` | `/api/auth/signup` | No | Register a new user and return JWT | `201`, `400`, `409` |
| `POST` | `/api/auth/login` | No | Authenticate user and return JWT | `200`, `400`, `401` |
| `GET` | `/api/auth/me` | Yes | Return currently authenticated user | `200`, `401` |
| `GET` | `/api/expenses` | Yes | List transactions (`?type=expense\|income&category=&month=YYYY-MM&search=`) | `200`, `400`, `401` |
| `POST` | `/api/expenses` | Yes | Add an expense or income (`type`: `"expense"` \| `"income"`, default `"expense"`) | `201`, `400`, `401` |
| `PUT` | `/api/expenses/:id` | Yes | Update a transaction owned by user | `200`, `400`, `401`, `404` |
| `DELETE` | `/api/expenses/:id` | Yes | Delete a transaction owned by user | `200`, `400`, `401`, `404` |
| `GET` | `/api/expenses/summary` | Yes | Monthly totals, cumulative balance, net deltas & category breakdowns (`?month=YYYY-MM`) | `200`, `400`, `401` |
| `GET` | `/api/goals` | Yes | List user's savings goals | `200`, `401` |
| `POST` | `/api/goals` | Yes | Create a savings goal (`title`, `target_amount`, `current_amount`, `target_date`, `icon`) | `201`, `400`, `401` |
| `PUT` | `/api/goals/:id` | Yes | Update a savings goal (e.g. add funds or edit target) | `200`, `400`, `401`, `404` |
| `DELETE` | `/api/goals/:id` | Yes | Delete a savings goal | `200`, `400`, `401`, `404` |
| `GET` | `/api/budgets` | Yes | List monthly category budgets joined with live `spent_amount` (`?month=YYYY-MM`) | `200`, `400`, `401` |
| `POST` | `/api/budgets` | Yes | Create or upsert a category budget (`category`, `limit_amount`) | `201`, `400`, `401` |
| `PUT` | `/api/budgets/:id` | Yes | Update a category budget | `200`, `400`, `401`, `404`, `409` |
| `DELETE` | `/api/budgets/:id` | Yes | Delete a category budget | `200`, `400`, `401`, `404` |

### Sample Request (`POST /api/expenses`)
```json
{
  "title": "Lunch Thali",
  "amount": 240.00,
  "type": "expense",
  "category": "Food",
  "expense_date": "2026-12-07",
  "notes": "Campus canteen"
}
```

## Testing & CI
- **Unit schema tests (no DB required):**
  ```bash
  npm run test:unit
  ```
- **API & PostgreSQL integration tests** (`node:test` + `node:assert/strict` covering auth, expense/income CRUD, monthly summaries + `deltaPct`, goals, budgets with live `spent_amount`, validation `400`s, IDOR `404` isolation, and automatic cleanup):
  ```bash
  npm test
  ```
- **GitHub Actions CI** ([.github/workflows/ci.yml](.github/workflows/ci.yml)): Runs on push/PR to `main` with Node 22 (`npm ci`, `node --check` across `src/`, `npm run test:unit`, and gated `npm run db:migrate && npm test` when `DATABASE_URL` secret is configured).

## Deploying on Render
1. Push this repo to GitHub.
2. In **Render Dashboard**, click **New + → Web Service** and select this repository.
3. Configure:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Add Environment Variables on Render:
   - `NODE_ENV=production`
   - `DATABASE_URL=<your Neon PostgreSQL connection string>`
   - `DATABASE_SSL=true`
   - `JWT_SECRET=<generate a random 64-char secret>`
   - `JWT_EXPIRES_IN=7d`
   - `CORS_ORIGIN=https://<your-vercel-app>.vercel.app`
5. After deploy, verify `https://<your-render-service>.onrender.com/api/health` returns `{"status":"ok","database":"connected"}`.
