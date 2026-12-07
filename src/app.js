import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { query } from "./db/pool.js";
import authRoutes from "./routes/auth.routes.js";
import expenseRoutes from "./routes/expense.routes.js";
import goalRoutes from "./routes/goal.routes.js";
import budgetRoutes from "./routes/budget.routes.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { HttpError } from "./utils/httpError.js";

const app = express();

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser tools (curl, Postman, health checks) and explicitly allowed web origins
      if (!origin || env.corsOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new HttpError(403, `Origin not allowed by CORS: ${origin}`));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use(express.json({ limit: "100kb" }));

app.get("/", (_req, res) => {
  res.status(200).json({
    service: "expense-tracker-api",
    status: "ok",
    docs: "/api/health",
  });
});

app.get("/api/health", async (_req, res, next) => {
  try {
    await query("SELECT 1", [], { readonly: true });
    return res.status(200).json({ status: "ok", database: "connected" });
  } catch (err) {
    return next(err);
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/expenses", expenseRoutes);
app.use("/api/goals", goalRoutes);
app.use("/api/budgets", budgetRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
