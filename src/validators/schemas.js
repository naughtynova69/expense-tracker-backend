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
  amount: z.coerce
    .number()
    .finite("Amount must be a valid number")
    .positive("Amount must be greater than 0")
    .max(99_999_999.99, "Amount exceeds maximum allowed value")
    .refine((val) => Math.round(val * 100) === val * 100, {
      message: "Amount can have at most 2 decimal places",
    }),
  category: z.enum(EXPENSE_CATEGORIES, {
    errorMap: () => ({
      message: `Category must be one of: ${EXPENSE_CATEGORIES.join(", ")}`,
    }),
  }),
  expense_date: z
    .string()
    .trim()
    .refine(isValidCalendarDate, "Date must be a valid YYYY-MM-DD date"),
  notes: z.string().trim().max(500).optional().default(""),
});

export const listExpensesQuerySchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES).optional(),
  month: z.string().regex(YEAR_MONTH_REGEX, "Month must use YYYY-MM format").optional(),
  search: z.string().trim().max(100).optional(),
});

export const summaryQuerySchema = z.object({
  month: z.string().regex(YEAR_MONTH_REGEX, "Month must use YYYY-MM format").optional(),
});

export const idParamSchema = z.coerce.number().int().positive("Invalid expense ID");
