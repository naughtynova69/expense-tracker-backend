import { z } from "zod";

export const EXPENSE_CATEGORIES = [
  "Food",
  "Transport",
  "Housing",
  "Utilities",
  "Entertainment",
  "Health",
  "Shopping",
  "Education",
  "Other",
];

export const INCOME_CATEGORIES = [
  "Salary",
  "Freelance",
  "Investments",
  "Gift",
  "Refund",
  "Other",
];

export const ALL_CATEGORIES = [...new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES])];

export const TRANSACTION_TYPES = ["expense", "income"];

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

function isValidCalendarDate(dateStr) {
  if (!ISO_DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function hasAtMostTwoDecimals(val) {
  return Math.abs(val * 100 - Math.round(val * 100)) < 1e-6;
}

const emptyToUndefined = (val) => (val === "" ? undefined : val);

const positiveAmountSchema = z.coerce
  .number()
  .finite("Amount must be a valid number")
  .positive("Amount must be greater than 0")
  .max(99_999_999.99, "Amount exceeds maximum allowed value")
  .refine(hasAtMostTwoDecimals, {
    message: "Amount can have at most 2 decimal places",
  });

const nonNegativeAmountSchema = z.coerce
  .number()
  .finite("Amount must be a valid number")
  .min(0, "Amount cannot be negative")
  .max(99_999_999.99, "Amount exceeds maximum allowed value")
  .refine(hasAtMostTwoDecimals, {
    message: "Amount can have at most 2 decimal places",
  });

export const signupSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(255),
  password: z.string().min(8, "Password must be at least 8 characters").max(72),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required").max(72),
});

export const expenseSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(140),
  amount: positiveAmountSchema,
  type: z.enum(TRANSACTION_TYPES).optional().default("expense"),
  category: z.enum(ALL_CATEGORIES, {
    errorMap: () => ({
      message: `Category must be one of: ${ALL_CATEGORIES.join(", ")}`,
    }),
  }),
  expense_date: z
    .string()
    .trim()
    .refine(isValidCalendarDate, "Date must be a valid YYYY-MM-DD date"),
  notes: z
    .preprocess((val) => (val === null || val === undefined ? "" : val), z.string().trim().max(500))
    .optional()
    .default(""),
});

export const listExpensesQuerySchema = z.object({
  category: z.preprocess(emptyToUndefined, z.enum(ALL_CATEGORIES).optional()),
  type: z.preprocess(emptyToUndefined, z.enum(TRANSACTION_TYPES).optional()),
  month: z.preprocess(
    emptyToUndefined,
    z.string().regex(YEAR_MONTH_REGEX, "Month must use YYYY-MM format").optional()
  ),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
});

export const summaryQuerySchema = z.object({
  month: z.preprocess(
    emptyToUndefined,
    z.string().regex(YEAR_MONTH_REGEX, "Month must use YYYY-MM format").optional()
  ),
});

export const goalSchema = z.object({
  title: z.string().trim().min(1, "Goal title is required").max(120),
  target_amount: positiveAmountSchema,
  current_amount: z
    .preprocess(
      (val) => (val === undefined || val === null || val === "" ? 0 : val),
      nonNegativeAmountSchema
    )
    .optional()
    .default(0),
  target_date: z
    .preprocess(
      (val) =>
        val === undefined || val === null || (typeof val === "string" && val.trim() === "")
          ? null
          : val,
      z
        .string()
        .trim()
        .refine(isValidCalendarDate, "Target date must be a valid YYYY-MM-DD date")
        .nullable()
    )
    .optional()
    .default(null),
  icon: z
    .preprocess(
      (val) =>
        val === undefined || val === null || (typeof val === "string" && val.trim() === "")
          ? "target"
          : val,
      z.string().trim().min(1).max(32)
    )
    .optional()
    .default("target"),
});

export const budgetSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES, {
    errorMap: () => ({
      message: `Category must be one of: ${EXPENSE_CATEGORIES.join(", ")}`,
    }),
  }),
  limit_amount: positiveAmountSchema,
});

export const budgetQuerySchema = z.object({
  month: z.preprocess(
    emptyToUndefined,
    z.string().regex(YEAR_MONTH_REGEX, "Month must use YYYY-MM format").optional()
  ),
});

export const idParamSchema = z.coerce.number().int().positive("Invalid ID");
