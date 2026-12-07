import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  ALL_CATEGORIES,
  expenseSchema,
  listExpensesQuerySchema,
  summaryQuerySchema,
  goalSchema,
  budgetSchema,
  budgetQuerySchema,
  idParamSchema,
} from "../src/validators/schemas.js";

describe("Zod validation schemas", () => {
  it("exports expense, income, and deduplicated union categories", () => {
    assert.ok(EXPENSE_CATEGORIES.includes("Food"));
    assert.ok(INCOME_CATEGORIES.includes("Salary"));
    assert.equal(new Set(ALL_CATEGORIES).size, ALL_CATEGORIES.length);
    for (const cat of [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES]) {
      assert.ok(ALL_CATEGORIES.includes(cat));
    }
  });

  it("validates expenseSchema with default type and floating-point-safe amounts", () => {
    const parsed = expenseSchema.parse({
      title: "  Lunch  ",
      amount: "1.15",
      category: "Food",
      expense_date: "2026-11-10",
    });
    assert.equal(parsed.title, "Lunch");
    assert.equal(parsed.amount, 1.15);
    assert.equal(parsed.type, "expense");
    assert.equal(parsed.notes, "");

    const income = expenseSchema.parse({
      title: "Salary",
      amount: 5000,
      type: "income",
      category: "Salary",
      expense_date: "2026-11-01",
      notes: null,
    });
    assert.equal(income.type, "income");
    assert.equal(income.notes, "");
  });

  it("rejects invalid expense dates, >2 decimals, invalid type, and non-positive amounts", () => {
    assert.throws(() =>
      expenseSchema.parse({
        title: "Bad Date",
        amount: 10,
        category: "Food",
        expense_date: "2026-02-30",
      })
    );
    assert.throws(() =>
      expenseSchema.parse({
        title: "Too Precise",
        amount: 10.123,
        category: "Food",
        expense_date: "2026-11-10",
      })
    );
    assert.throws(() =>
      expenseSchema.parse({
        title: "Bad Type",
        amount: 10,
        type: "transfer",
        category: "Food",
        expense_date: "2026-11-10",
      })
    );
    assert.throws(() =>
      expenseSchema.parse({
        title: "Zero",
        amount: 0,
        category: "Food",
        expense_date: "2026-11-10",
      })
    );
  });

  it("treats empty query strings as omitted while rejecting invalid filters", () => {
    const empty = listExpensesQuerySchema.parse({
      category: "",
      type: "",
      month: "",
      search: "",
    });
    assert.equal(empty.category, undefined);
    assert.equal(empty.type, undefined);
    assert.equal(empty.month, undefined);
    assert.equal(empty.search, undefined);

    const valid = listExpensesQuerySchema.parse({
      category: "Salary",
      type: "income",
      month: "2026-11",
      search: "bonus",
    });
    assert.equal(valid.type, "income");
    assert.equal(valid.category, "Salary");

    assert.throws(() => summaryQuerySchema.parse({ month: "2026-13" }));
    assert.throws(() => budgetQuerySchema.parse({ month: "nov-2026" }));
  });

  it("validates goalSchema defaults and optional target_date", () => {
    const minimal = goalSchema.parse({
      title: "Emergency Fund",
      target_amount: 10000,
      target_date: "",
      icon: "",
    });
    assert.equal(minimal.current_amount, 0);
    assert.equal(minimal.target_date, null);
    assert.equal(minimal.icon, "target");

    const full = goalSchema.parse({
      title: "Japan Trip",
      target_amount: 3500.5,
      current_amount: 1200.25,
      target_date: "2027-06-15",
      icon: "plane",
    });
    assert.equal(full.current_amount, 1200.25);
    assert.equal(full.target_date, "2027-06-15");
    assert.equal(full.icon, "plane");

    assert.throws(() =>
      goalSchema.parse({
        title: "Negative",
        target_amount: 500,
        current_amount: -10,
      })
    );
  });

  it("validates budgetSchema strictly against EXPENSE_CATEGORIES and positive limits", () => {
    const parsed = budgetSchema.parse({ category: "Food", limit_amount: "600.50" });
    assert.equal(parsed.category, "Food");
    assert.equal(parsed.limit_amount, 600.5);

    assert.throws(() => budgetSchema.parse({ category: "Salary", limit_amount: 500 }));
    assert.throws(() => budgetSchema.parse({ category: "Food", limit_amount: -50 }));
    assert.throws(() => idParamSchema.parse("abc"));
    assert.equal(idParamSchema.parse("42"), 42);
  });
});
