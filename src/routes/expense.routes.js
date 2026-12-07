import { Router } from "express";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import {
  EXPENSE_CATEGORIES,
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

// Keep /categories and /summary registered BEFORE /:id so Express doesn't treat them as IDs
router.get("/categories", (_req, res) => {
  res.status(200).json({ categories: EXPENSE_CATEGORIES });
});

router.get("/summary", async (req, res, next) => {
  try {
    const parsed = summaryQuerySchema.parse(req.query);
    const month = parsed.month || currentYearMonth();
    const startDate = monthStartDate(month);

    // Half-open date range [startDate, startDate + 1 month) lets Postgres use idx_expenses_user_date
    const [totalsRes, breakdownRes] = await Promise.all([
      query(
        `SELECT
           COALESCE(SUM(amount), 0)::float8 AS total,
           COUNT(*)::int AS count
         FROM expenses
         WHERE user_id = $1
           AND expense_date >= $2::date
           AND expense_date < ($2::date + INTERVAL '1 month')`,
        [req.user.id, startDate],
        { readonly: true }
      ),
      query(
        `SELECT
           category,
           COALESCE(SUM(amount), 0)::float8 AS total,
           COUNT(*)::int AS count
         FROM expenses
         WHERE user_id = $1
           AND expense_date >= $2::date
           AND expense_date < ($2::date + INTERVAL '1 month')
         GROUP BY category
         ORDER BY total DESC`,
        [req.user.id, startDate],
        { readonly: true }
      ),
    ]);

    return res.status(200).json({
      month,
      total: Number(totalsRes.rows[0].total.toFixed(2)),
      count: totalsRes.rows[0].count,
      byCategory: breakdownRes.rows.map((row) => ({
        category: row.category,
        total: Number(row.total.toFixed(2)),
        count: row.count,
      })),
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const { category, month, search } = listExpensesQuerySchema.parse(req.query);

    const conditions = ["user_id = $1"];
    const params = [req.user.id];

    if (category) {
      params.push(category);
      conditions.push(`category = $${params.length}`);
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
    const { title, amount, category, expense_date, notes } = expenseSchema.parse(req.body);

    const result = await query(
      `INSERT INTO expenses (user_id, title, amount, category, expense_date, notes)
       VALUES ($1, $2, $3, $4, $5::date, $6)
       RETURNING
         id,
         title,
         amount::float8 AS amount,
         category,
         TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date,
         notes,
         created_at,
         updated_at`,
      [req.user.id, title, amount, category, expense_date, notes]
    );

    return res.status(201).json({ expense: result.rows[0] });
  } catch (err) {
    return next(err);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    const id = idParamSchema.parse(req.params.id);
    const { title, amount, category, expense_date, notes } = expenseSchema.parse(req.body);

    const result = await query(
      `UPDATE expenses
       SET
         title = $3,
         amount = $4,
         category = $5,
         expense_date = $6::date,
         notes = $7,
         updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING
         id,
         title,
         amount::float8 AS amount,
         category,
         TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date,
         notes,
         created_at,
         updated_at`,
      [id, req.user.id, title, amount, category, expense_date, notes]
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
