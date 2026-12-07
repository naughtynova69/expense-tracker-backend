import { Router } from "express";
import bcrypt from "bcryptjs";
import { query } from "../db/pool.js";
import { signupSchema, loginSchema } from "../validators/schemas.js";
import { signToken, requireAuth } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";

const router = Router();
const BCRYPT_ROUNDS = 10;

router.post("/signup", async (req, res, next) => {
  try {
    const { name, email, password } = signupSchema.parse(req.body);
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const result = await query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at`,
      [name, email, passwordHash]
    );

    const user = result.rows[0];
    const token = signToken(user);

    return res.status(201).json({ token, user });
  } catch (err) {
    if (err.code === "23505") {
      return next(new HttpError(409, "An account with this email already exists"));
    }
    return next(err);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);

    const result = await query(
      `SELECT id, name, email, password_hash, created_at
       FROM users
       WHERE email = $1`,
      [email],
      { readonly: true }
    );

    const row = result.rows[0];
    if (!row) {
      throw new HttpError(401, "Invalid email or password");
    }

    const matches = await bcrypt.compare(password, row.password_hash);
    if (!matches) {
      throw new HttpError(401, "Invalid email or password");
    }

    const user = {
      id: row.id,
      name: row.name,
      email: row.email,
      created_at: row.created_at,
    };
    const token = signToken(user);

    return res.status(200).json({ token, user });
  } catch (err) {
    return next(err);
  }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, name, email, created_at
       FROM users
       WHERE id = $1`,
      [req.user.id],
      { readonly: true }
    );

    const user = result.rows[0];
    if (!user) {
      throw new HttpError(401, "User account no longer exists");
    }

    return res.status(200).json({ user });
  } catch (err) {
    return next(err);
  }
});

export default router;
