import { Router } from "express";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import {
  ALL_CATEGORIES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  expenseSchema,
  idParamSchema,
  listExpensesQuerySchema,
  summaryQuerySchema,
} from "../validators/schemas.js";
import { HttpError } from "../utils/httpError.js";

const router = Router();
router.use(requireAuth);

function currentYearMonth() {
  return new Date().toISOString().slice(0, 7);
}

function monthStartDate(yearMonth) {
  return `${yearMonth}-01`;
}

function round2(value) {
  const rounded = Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function computeDeltaPct(total, prevTotal) {
  if (prevTotal <= 0) return null;
  return Math.round(((total - prevTotal) / prevTotal) * 100);
}

function mapCategoryBreakdown(rows, targetType) {
  return rows
    .filter((row) => row.type === targetType)
    .map((row) => {
      const total = round2(row.total);
      const prevTotal = round2(row.prev_total);
      return {
        category: row.category,
        total,
        count: row.count,
        prevTotal,
        deltaPct: computeDeltaPct(total, prevTotal),
      };
    });
}

// Keep /categories and /summary registered BEFORE /:id so Express doesn't treat them as IDs
router.get("/categories", (_req, res) => {
  res.status(200).json({
    categories: EXPENSE_CATEGORIES,
    expenseCategories: EXPENSE_CATEGORIES,
    incomeCategories: INCOME_CATEGORIES,
    allCategories: ALL_CATEGORIES,
  });
});

router.get("/summary", async (req, res, next) => {
  try {
    const parsed = summaryQuerySchema.parse(req.query);
    const month = parsed.month || currentYearMonth();
    const startDate = monthStartDate(month);

    const [monthlyRes, balanceRes, breakdownRes] = await Promise.all([
      query(
        `SELECT
           COALESCE(SUM(amount) FILTER (WHERE type = 'expense' AND expense_date >= $2::date), 0)::float8 AS total_expense,
           COALESCE(SUM(amount) FILTER (WHERE type = 'income' AND expense_date >= $2::date), 0)::float8 AS total_income,
           COUNT(*) FILTER (WHERE type = 'expense' AND expense_date >= $2::date)::int AS expense_count,
           COUNT(*) FILTER (WHERE type = 'income' AND expense_date >= $2::date)::int AS income_count,
           COALESCE(SUM(amount) FILTER (WHERE type = 'expense' AND expense_date < $2::date), 0)::float8 AS prev_expense,
           COALESCE(SUM(amount) FILTER (WHERE type = 'income' AND expense_date < $2::date), 0)::float8 AS prev_income
         FROM expenses
         WHERE user_id = $1
           AND expense_date >= ($2::date - INTERVAL '1 month')
           AND expense_date < ($2::date + INTERVAL '1 month')`,
        [req.user.id, startDate],
        { readonly: true }
      ),
      query(
        `SELECT
           COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE -amount END), 0)::float8 AS balance
         FROM expenses
         WHERE user_id = $1`,
        [req.user.id],
        { readonly: true }
      ),
      query(
        `SELECT
           type,
           category,
           COALESCE(SUM(amount) FILTER (WHERE expense_date >= $2::date), 0)::float8 AS total,
           COUNT(*) FILTER (WHERE expense_date >= $2::date)::int AS count,
           COALESCE(SUM(amount) FILTER (WHERE expense_date < $2::date), 0)::float8 AS prev_total
         FROM expenses
         WHERE user_id = $1
           AND expense_date >= ($2::date - INTERVAL '1 month')
           AND expense_date < ($2::date + INTERVAL '1 month')
         GROUP BY type, category
         HAVING COUNT(*) FILTER (WHERE expense_date >= $2::date) > 0
         ORDER BY total DESC, category ASC`,
        [req.user.id, startDate],
        { readonly: true }
      ),
    ]);

    const m = monthlyRes.rows[0];
    const total = round2(m.total_expense);
    const totalIncome = round2(m.total_income);
    const monthlyNet = round2(totalIncome - total);
    const prevMonthNet = round2(m.prev_income - m.prev_expense);
    const balance = round2(balanceRes.rows[0].balance);
    const balanceDelta = round2(monthlyNet - prevMonthNet);
    const expenseCount = m.expense_count;
    const incomeCount = m.income_count;

    return res.status(200).json({
      month,
      total,
      totalIncome,
      monthlyNet,
      balance,
      balanceDelta,
      count: expenseCount + incomeCount,
      expenseCount,
      incomeCount,
      byCategory: mapCategoryBreakdown(breakdownRes.rows, "expense"),
      incomeByCategory: mapCategoryBreakdown(breakdownRes.rows, "income"),
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const { category, type, month, search } = listExpensesQuerySchema.parse(req.query);

    const conditions = ["user_id = $1"];
    const params = [req.user.id];

    if (category) {
      params.push(category);
      conditions.push(`category = $${params.length}`);
    }

    if (type) {
      params.push(type);
      conditions.push(`type = $${params.length}`);
    }

    if (month) {
      params.push(monthStartDate(month));
      const idx = params.length;
      conditions.push(
        `expense_date >= $${idx}::date AND expense_date < ($${idx}::date + INTERVAL '1 month')`
      );
    }

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(title ILIKE $${idx} OR notes ILIKE $${idx})`);
    }

    const result = await query(
      `SELECT
         id,
         title,
         amount::float8 AS amount,
         type,
         category,
         TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date,
         notes,
         created_at,
         updated_at
       FROM expenses
       WHERE ${conditions.join(" AND ")}
       ORDER BY expense_date DESC, id DESC`,
      params,
      { readonly: true }
    );

    return res.status(200).json({ expenses: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const { title, amount, type, category, expense_date, notes } = expenseSchema.parse(req.body);

    const result = await query(
      `INSERT INTO expenses (user_id, title, amount, type, category, expense_date, notes)
       VALUES ($1, $2, $3, $4, $5, $6::date, $7)
       RETURNING
         id,
         title,
         amount::float8 AS amount,
         type,
         category,
         TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date,
         notes,
         created_at,
         updated_at`,
      [req.user.id, title, amount, type, category, expense_date, notes]
    );

    return res.status(201).json({ expense: result.rows[0] });
  } catch (err) {
    return next(err);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    const id = idParamSchema.parse(req.params.id);
    const { title, amount, type, category, expense_date, notes } = expenseSchema.parse(req.body);

    const result = await query(
      `UPDATE expenses
       SET
         title = $3,
         amount = $4,
         type = $5,
         category = $6,
         expense_date = $7::date,
         notes = $8,
         updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING
         id,
         title,
         amount::float8 AS amount,
         type,
         category,
         TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date,
         notes,
         created_at,
         updated_at`,
      [id, req.user.id, title, amount, type, category, expense_date, notes]
    );

    if (result.rowCount === 0) {
      throw new HttpError(404, "Expense not found");
    }

    return res.status(200).json({ expense: result.rows[0] });
  } catch (err) {
    return next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const id = idParamSchema.parse(req.params.id);

    const result = await query(
      `DELETE FROM expenses
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [id, req.user.id]
    );

    if (result.rowCount === 0) {
      throw new HttpError(404, "Expense not found");
    }

    return res.status(200).json({ deleted: true, id: result.rows[0].id });
  } catch (err) {
    return next(err);
  }
});

export default router;
