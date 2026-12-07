-- Expense Tracker PostgreSQL Schema (Idempotent)
-- Rollback strategy:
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

-- Composite indexes aligned with real query access patterns:
-- 1) Filtering a user's expenses by month / sorting newest first
CREATE INDEX IF NOT EXISTS idx_expenses_user_date
  ON expenses (user_id, expense_date DESC);

-- 2) Filtering a user's expenses by category and computing category summaries
CREATE INDEX IF NOT EXISTS idx_expenses_user_category
  ON expenses (user_id, category);
