import { ZodError } from "zod";
import { env } from "../config/env.js";
import { HttpError } from "../utils/httpError.js";

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join(".") || "body",
      message: issue.message,
    }));
    return res.status(400).json({ error: "Validation failed", details });
  }

  if (err instanceof HttpError) {
    const body = { error: err.message };
    if (err.details) body.details = err.details;
    return res.status(err.status).json(body);
  }

  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Malformed JSON request body" });
  }

  // PostgreSQL error code mapping
  if (err.code === "23505") {
    return res.status(409).json({ error: "A record with that unique value already exists" });
  }
  if (err.code === "22P02" || err.code === "23514" || err.code === "23503") {
    return res.status(400).json({ error: "Invalid input data" });
  }

  console.error("Unhandled server error:", err);
  return res.status(500).json({
    error: env.nodeEnv === "production" ? "Internal server error" : err.message,
  });
}
