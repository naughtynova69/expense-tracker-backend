import { Router } from "express";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { budgetQuerySchema, budgetSchema, idParamSchema } from "../validators/schemas.js";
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

async function fetchCategoryMonthSpend(userId, category, month) {
  const startDate = monthStartDate(month);
  const spendRes = await query(
    `SELECT COALESCE(SUM(amount), 0)::float8 AS spent_amount
     FROM expenses
     WHERE user_id = $1
       AND type = 'expense'
       AND category = $2
       AND expense_date >= $3::date
       AND expense_date < ($3::date + INTERVAL '1 month')`,
    [userId, category, startDate],
    { readonly: true }
  );
  return round2(spendRes.rows[0].spent_amount);
}

router.get("/", async (req, res, next) => {
  try {
    const parsed = budgetQuerySchema.parse(req.query);
    const month = parsed.month || currentYearMonth();
    const startDate = monthStartDate(month);

    const result = await query(
      `SELECT
         b.id,
         b.category,
         b.limit_amount::float8 AS limit_amount,
         COALESCE(s.spent_amount, 0)::float8 AS spent_amount,
         b.created_at,
         b.updated_at
       FROM budgets b
       LEFT JOIN (
         SELECT
           category,
           COALESCE(SUM(amount), 0) AS spent_amount
         FROM expenses
         WHERE user_id = $1
           AND type = 'expense'
           AND expense_date >= $2::date
           AND expense_date < ($2::date + INTERVAL '1 month')
         GROUP BY category
       ) s ON s.category = b.category
       WHERE b.user_id = $1
       ORDER BY b.category ASC`,
      [req.user.id, startDate],
      { readonly: true }
    );

    const budgets = result.rows.map((row) => ({
      ...row,
      limit_amount: round2(row.limit_amount),
      spent_amount: round2(row.spent_amount),
    }));

    return res.status(200).json({ month, budgets });
  } catch (err) {
    return next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const { category, limit_amount } = budgetSchema.parse(req.body);
    const { month: queryMonth } = budgetQuerySchema.parse(req.query);
    const month = queryMonth || currentYearMonth();

    const result = await query(
      `INSERT INTO budgets (user_id, category, limit_amount)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, category)
       DO UPDATE SET
         limit_amount = EXCLUDED.limit_amount,
         updated_at = NOW()
       RETURNING id, category, limit_amount::float8 AS limit_amount, created_at, updated_at`,
      [req.user.id, category, limit_amount]
    );

    const spentAmount = await fetchCategoryMonthSpend(req.user.id, category, month);
    const row = result.rows[0];

    return res.status(201).json({
      budget: {
        ...row,
        limit_amount: round2(row.limit_amount),
        spent_amount: spentAmount,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    const id = idParamSchema.parse(req.params.id);
    const { category, limit_amount } = budgetSchema.parse(req.body);
    const { month: queryMonth } = budgetQuerySchema.parse(req.query);
    const month = queryMonth || currentYearMonth();

    const result = await query(
      `UPDATE budgets
       SET
         category = $3,
         limit_amount = $4,
         updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING id, category, limit_amount::float8 AS limit_amount, created_at, updated_at`,
      [id, req.user.id, category, limit_amount]
    );

    if (result.rowCount === 0) {
      throw new HttpError(404, "Budget not found");
    }

    const spentAmount = await fetchCategoryMonthSpend(req.user.id, category, month);
    const row = result.rows[0];

    return res.status(200).json({
      budget: {
        ...row,
        limit_amount: round2(row.limit_amount),
        spent_amount: spentAmount,
      },
    });
  } catch (err) {
    if (err.code === "23505") {
      return next(new HttpError(409, "A budget for this category already exists"));
    }
    return next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const id = idParamSchema.parse(req.params.id);

    const result = await query(
      `DELETE FROM budgets
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [id, req.user.id]
    );

    if (result.rowCount === 0) {
      throw new HttpError(404, "Budget not found");
    }

    return res.status(200).json({ deleted: true, id: result.rows[0].id });
  } catch (err) {
    return next(err);
  }
});

export default router;
