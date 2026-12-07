-- Expense Tracker PostgreSQL Schema (Idempotent & Backward-Compatible)
-- Rollback strategy:
--   DROP TABLE IF EXISTS budgets;
--   DROP INDEX CONCURRENTLY IF EXISTS idx_goals_user;
--   DROP TABLE IF EXISTS goals;
--   DROP INDEX CONCURRENTLY IF EXISTS idx_expenses_user_type_date;
--   ALTER TABLE expenses DROP COLUMN IF EXISTS type;
--   DROP INDEX IF EXISTS idx_expenses_user_category;
--   DROP INDEX IF EXISTS idx_expenses_user_date;
--   DROP TABLE IF EXISTS expenses;
--   DROP TABLE IF EXISTS users;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS expenses (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(140) NOT NULL,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  category VARCHAR(40) NOT NULL,
  expense_date DATE NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE expenses
  ADD COLUMN IF NOT EXISTS type VARCHAR(10) NOT NULL DEFAULT 'expense'
  CHECK (type IN ('expense', 'income'));

CREATE TABLE IF NOT EXISTS goals (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(120) NOT NULL,
  target_amount NUMERIC(10, 2) NOT NULL CHECK (target_amount > 0),
  current_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  target_date DATE,
  icon VARCHAR(32) NOT NULL DEFAULT 'target',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS budgets (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category VARCHAR(40) NOT NULL,
  limit_amount NUMERIC(10, 2) NOT NULL CHECK (limit_amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, category)
);

-- Composite indexes aligned with real query access patterns:
-- 1) Filtering a user's expenses by month / sorting newest first
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_expenses_user_date
  ON expenses (user_id, expense_date DESC);

-- 2) Filtering a user's expenses by category and computing category summaries
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_expenses_user_category
  ON expenses (user_id, category);

-- 3) Filtering a user's transactions by type (expense/income) and date range
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_expenses_user_type_date
  ON expenses (user_id, type, expense_date DESC);

-- 4) Listing a user's savings goals
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_goals_user
  ON goals (user_id);
