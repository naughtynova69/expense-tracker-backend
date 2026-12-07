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
- **`expenses`**: `id`, `user_id (FK -> users.id ON DELETE CASCADE)`, `title`, `amount NUMERIC(10,2) CHECK (amount > 0)`, `category`, `expense_date`, `notes`, `created_at`, `updated_at`
- **Indexes**:
  - `idx_expenses_user_date (user_id, expense_date DESC)` — index-backed monthly range queries & newest-first listing
  - `idx_expenses_user_category (user_id, category)` — fast category filtering & summaries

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

All `/api/expenses/*` endpoints and `/api/auth/me` require the header:
`Authorization: Bearer <jwt_token>`

| Method | Endpoint | Auth | Description | Status Codes |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/health` | No | Verifies API and PostgreSQL connectivity | `200`, `500` |
| `POST` | `/api/auth/signup` | No | Register a new user and return JWT | `201`, `400`, `409` |
| `POST` | `/api/auth/login` | No | Authenticate user and return JWT | `200`, `400`, `401` |
| `GET` | `/api/auth/me` | Yes | Return currently authenticated user | `200`, `401` |
| `GET` | `/api/expenses` | Yes | List user's expenses (`?category=&month=YYYY-MM&search=`) | `200`, `400`, `401` |
| `POST` | `/api/expenses` | Yes | Add a new expense | `201`, `400`, `401` |
| `PUT` | `/api/expenses/:id` | Yes | Update an existing expense owned by user | `200`, `400`, `401`, `404` |
| `DELETE` | `/api/expenses/:id` | Yes | Delete an expense owned by user | `200`, `400`, `401`, `404` |
| `GET` | `/api/expenses/summary` | Yes | Monthly total & category breakdown (`?month=YYYY-MM`) | `200`, `400`, `401` |

### Sample Request (`POST /api/expenses`)
```json
{
  "title": "Lunch Thali",
  "amount": 240.00,
  "category": "Food",
  "expense_date": "2026-12-07",
  "notes": "Campus canteen"
}
```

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
