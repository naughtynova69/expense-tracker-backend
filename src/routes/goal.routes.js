import { Router } from "express";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { goalSchema, idParamSchema } from "../validators/schemas.js";
import { HttpError } from "../utils/httpError.js";

const router = Router();
router.use(requireAuth);

const GOAL_SELECT_FIELDS = `
  id,
  title,
  target_amount::float8 AS target_amount,
  current_amount::float8 AS current_amount,
  CASE
    WHEN target_date IS NOT NULL THEN TO_CHAR(target_date, 'YYYY-MM-DD')
    ELSE NULL
  END AS target_date,
  icon,
  created_at,
  updated_at
`;

router.get("/", async (req, res, next) => {
  try {
    const result = await query(
      `SELECT ${GOAL_SELECT_FIELDS}
       FROM goals
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC`,
      [req.user.id],
      { readonly: true }
    );

    return res.status(200).json({ goals: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const { title, target_amount, current_amount, target_date, icon } = goalSchema.parse(req.body);

    const result = await query(
      `INSERT INTO goals (user_id, title, target_amount, current_amount, target_date, icon)
       VALUES ($1, $2, $3, $4, $5::date, $6)
       RETURNING ${GOAL_SELECT_FIELDS}`,
      [req.user.id, title, target_amount, current_amount, target_date, icon]
    );

    return res.status(201).json({ goal: result.rows[0] });
  } catch (err) {
    return next(err);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    const id = idParamSchema.parse(req.params.id);
    const { title, target_amount, current_amount, target_date, icon } = goalSchema.parse(req.body);

    const result = await query(
      `UPDATE goals
       SET
         title = $3,
         target_amount = $4,
         current_amount = $5,
         target_date = $6::date,
         icon = $7,
         updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING ${GOAL_SELECT_FIELDS}`,
      [id, req.user.id, title, target_amount, current_amount, target_date, icon]
    );

    if (result.rowCount === 0) {
      throw new HttpError(404, "Goal not found");
    }

    return res.status(200).json({ goal: result.rows[0] });
  } catch (err) {
    return next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const id = idParamSchema.parse(req.params.id);

    const result = await query(
      `DELETE FROM goals
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [id, req.user.id]
    );

    if (result.rowCount === 0) {
      throw new HttpError(404, "Goal not found");
    }

    return res.status(200).json({ deleted: true, id: result.rows[0].id });
  } catch (err) {
    return next(err);
  }
});

export default router;
