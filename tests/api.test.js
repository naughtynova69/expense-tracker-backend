import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import app from "../src/app.js";
import { query, closePools } from "../src/db/pool.js";

let server;
let baseUrl;
const createdUserIds = [];

async function api(path, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  return { status: response.status, data };
}

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  try {
    if (createdUserIds.length > 0) {
      await query("DELETE FROM users WHERE id = ANY($1::int[])", [createdUserIds]);
    }
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closePools();
  }
});

describe("Expense Tracker REST API Integration Suite", () => {
  const runId = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const userA = {
    name: "Alice Fintech",
    email: `alice.test.${runId}@example.com`,
    password: "Password123!",
  };
  const userB = {
    name: "Bob Neighbor",
    email: `bob.test.${runId}@example.com`,
    password: "Password456!",
  };

  let tokenA;
  let tokenB;
  let userAExpenseId;
  let userAGoalId;
  let userABudgetId;

  it("serves root status and live PostgreSQL health check", async () => {
    const root = await api("/");
    assert.equal(root.status, 200);
    assert.equal(root.data.status, "ok");

    const health = await api("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.data.status, "ok");
    assert.equal(health.data.database, "connected");
  });

  it("handles signup, duplicate 409, login, invalid 401, and /me", async () => {
    const signupA = await api("/api/auth/signup", { method: "POST", body: userA });
    assert.equal(signupA.status, 201);
    assert.ok(signupA.data.token);
    assert.equal(signupA.data.user.email, userA.email);
    createdUserIds.push(signupA.data.user.id);
    tokenA = signupA.data.token;

    const dupSignup = await api("/api/auth/signup", { method: "POST", body: userA });
    assert.equal(dupSignup.status, 409);

    const badLogin = await api("/api/auth/login", {
      method: "POST",
      body: { email: userA.email, password: "WrongPassword!" },
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await api("/api/auth/login", {
      method: "POST",
      body: { email: userA.email, password: userA.password },
    });
    assert.equal(goodLogin.status, 200);
    assert.ok(goodLogin.data.token);

    const me = await api("/api/auth/me", { token: tokenA });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.email, userA.email);

    const unauth = await api("/api/expenses");
    assert.equal(unauth.status, 401);

    const badToken = await api("/api/goals", { token: "not-a-valid-jwt" });
    assert.equal(badToken.status, 401);

    const signupB = await api("/api/auth/signup", { method: "POST", body: userB });
    assert.equal(signupB.status, 201);
    createdUserIds.push(signupB.data.user.id);
    tokenB = signupB.data.token;
  });

  it("rejects invalid payloads with 400 validation errors", async () => {
    const badExpense = await api("/api/expenses", {
      method: "POST",
      token: tokenA,
      body: {
        title: "",
        amount: -25,
        type: "wire",
        category: "UnknownCat",
        expense_date: "2026-02-30",
      },
    });
    assert.equal(badExpense.status, 400);
    assert.equal(badExpense.data.error, "Validation failed");
    assert.ok(Array.isArray(badExpense.data.details));

    const badSummary = await api("/api/expenses/summary?month=2026-99", { token: tokenA });
    assert.equal(badSummary.status, 400);

    const badGoal = await api("/api/goals", {
      method: "POST",
      token: tokenA,
      body: { title: "Bad Goal", target_amount: 0, current_amount: -5 },
    });
    assert.equal(badGoal.status, 400);

    const badBudget = await api("/api/budgets", {
      method: "POST",
      token: tokenA,
      body: { category: "Salary", limit_amount: 500 },
    });
    assert.equal(badBudget.status, 400);

    const badId = await api("/api/expenses/not-a-number", { method: "DELETE", token: tokenA });
    assert.equal(badId.status, 400);
  });

  it("seeds a realistic 20-entry multi-month dataset and validates CRUD, filters, and summary deltas", async () => {
    const entries = [
      // October 2026 (8 entries: 2 income = 5500, 6 expense = 2100, net = 3400)
      { title: "October Salary", amount: 4800, type: "income", category: "Salary", expense_date: "2026-10-01", notes: "Monthly payroll" },
      { title: "Design Consulting", amount: 700, type: "income", category: "Freelance", expense_date: "2026-10-15", notes: "Landing page" },
      { title: "Oct Rent", amount: 1400, type: "expense", category: "Housing", expense_date: "2026-10-02", notes: "Apartment" },
      { title: "Oct Groceries", amount: 250, type: "expense", category: "Food", expense_date: "2026-10-05", notes: "Supermarket" },
      { title: "Oct Dining", amount: 150, type: "expense", category: "Food", expense_date: "2026-10-18", notes: "Friends dinner" },
      { title: "Oct Metro Pass", amount: 100, type: "expense", category: "Transport", expense_date: "2026-10-06", notes: "Transit card" },
      { title: "Oct Electric Bill", amount: 120, type: "expense", category: "Utilities", expense_date: "2026-10-12", notes: "Power" },
      { title: "Oct Movie Night", amount: 80, type: "expense", category: "Entertainment", expense_date: "2026-10-22", notes: "Cinema" },

      // November 2026 (12 entries: 3 income = 6090.50, 9 expense = 2535.50, net = 3555.00)
      { title: "November Salary", amount: 5280, type: "income", category: "Salary", expense_date: "2026-11-01", notes: "Payroll raise" },
      { title: "UI Audit Freelance", amount: 560, type: "income", category: "Freelance", expense_date: "2026-11-10", notes: "UX review" },
      { title: "Dividend Payout", amount: 250.5, type: "income", category: "Investments", expense_date: "2026-11-18", notes: "Quarterly ETF" },
      { title: "Nov Rent", amount: 1400, type: "expense", category: "Housing", expense_date: "2026-11-02", notes: "Apartment" },
      { title: "Nov Supermarket", amount: 310.25, category: "Food", expense_date: "2026-11-04", notes: "Default type test" }, // type omitted -> defaults to expense
      { title: "Nov Coffee & Lunch", amount: 189.75, type: "expense", category: "Food", expense_date: "2026-11-14", notes: "Work cafes" },
      { title: "Nov Train & Rides", amount: 75, type: "expense", category: "Transport", expense_date: "2026-11-07", notes: "Commute" },
      { title: "Nov Internet & Power", amount: 150, type: "expense", category: "Utilities", expense_date: "2026-11-11", notes: "Home bills" },
      { title: "Winter Jacket", amount: 220, type: "expense", category: "Shopping", expense_date: "2026-11-15", notes: "Outerwear" },
      { title: "Dental Checkup", amount: 95.5, type: "expense", category: "Health", expense_date: "2026-11-19", notes: "Clinic visit" },
      { title: "Online Course", amount: 60, type: "expense", category: "Education", expense_date: "2026-11-21", notes: "Postgres mastery" },
      { title: "Gift Wrap & Misc", amount: 35, type: "expense", category: "Other", expense_date: "2026-11-25", notes: "Supplies" },
    ];

    const created = [];
    for (const entry of entries) {
      const res = await api("/api/expenses", { method: "POST", token: tokenA, body: entry });
      assert.equal(res.status, 201);
      assert.equal(res.data.expense.type, entry.type || "expense");
      created.push(res.data.expense);
    }
    assert.equal(created.length, 20);
    userAExpenseId = created[0].id;

    // Test PUT and DELETE on a temporary extra row
    const temp = await api("/api/expenses", {
      method: "POST",
      token: tokenA,
      body: {
        title: "Temp Snack",
        amount: 12.5,
        type: "expense",
        category: "Food",
        expense_date: "2026-11-26",
      },
    });
    assert.equal(temp.status, 201);

    const updated = await api(`/api/expenses/${temp.data.expense.id}`, {
      method: "PUT",
      token: tokenA,
      body: {
        title: "Refunded Snack",
        amount: 15.0,
        type: "income",
        category: "Refund",
        expense_date: "2026-11-26",
        notes: "Store credit",
      },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.expense.type, "income");
    assert.equal(updated.data.expense.category, "Refund");
    assert.equal(updated.data.expense.amount, 15);

    const removed = await api(`/api/expenses/${temp.data.expense.id}`, {
      method: "DELETE",
      token: tokenA,
    });
    assert.equal(removed.status, 200);
    assert.equal(removed.data.deleted, true);

    // Filter checks
    const novAll = await api("/api/expenses?month=2026-11&category=&type=&search=", { token: tokenA });
    assert.equal(novAll.status, 200);
    assert.equal(novAll.data.expenses.length, 12);
    assert.ok(novAll.data.expenses.every((row) => row.type === "expense" || row.type === "income"));

    const novIncome = await api("/api/expenses?month=2026-11&type=income", { token: tokenA });
    assert.equal(novIncome.status, 200);
    assert.equal(novIncome.data.expenses.length, 3);
    assert.ok(novIncome.data.expenses.every((row) => row.type === "income"));

    const novFood = await api("/api/expenses?month=2026-11&type=expense&category=Food", { token: tokenA });
    assert.equal(novFood.status, 200);
    assert.equal(novFood.data.expenses.length, 2);

    const searchCoffee = await api("/api/expenses?search=Coffee", { token: tokenA });
    assert.equal(searchCoffee.status, 200);
    assert.equal(searchCoffee.data.expenses.length, 1);
    assert.equal(searchCoffee.data.expenses[0].title, "Nov Coffee & Lunch");

    // Summary & vs-last-month deltas
    const summaryRes = await api("/api/expenses/summary?month=2026-11", { token: tokenA });
    assert.equal(summaryRes.status, 200);
    const s = summaryRes.data;
    assert.equal(s.month, "2026-11");
    assert.equal(s.total, 2535.5);
    assert.equal(s.totalIncome, 6090.5);
    assert.equal(s.monthlyNet, 3555);
    assert.equal(s.balance, 6955);
    assert.equal(s.balanceDelta, 155);
    assert.equal(s.count, 12);
    assert.equal(s.expenseCount, 9);
    assert.equal(s.incomeCount, 3);

    const foodCat = s.byCategory.find((c) => c.category === "Food");
    assert.deepEqual(foodCat, { category: "Food", total: 500, count: 2, prevTotal: 400, deltaPct: 25 });

    const transportCat = s.byCategory.find((c) => c.category === "Transport");
    assert.deepEqual(transportCat, { category: "Transport", total: 75, count: 1, prevTotal: 100, deltaPct: -25 });

    const housingCat = s.byCategory.find((c) => c.category === "Housing");
    assert.deepEqual(housingCat, { category: "Housing", total: 1400, count: 1, prevTotal: 1400, deltaPct: 0 });

    const shoppingCat = s.byCategory.find((c) => c.category === "Shopping");
    assert.deepEqual(shoppingCat, { category: "Shopping", total: 220, count: 1, prevTotal: 0, deltaPct: null });

    const salaryCat = s.incomeByCategory.find((c) => c.category === "Salary");
    assert.deepEqual(salaryCat, { category: "Salary", total: 5280, count: 1, prevTotal: 4800, deltaPct: 10 });

    const freelanceCat = s.incomeByCategory.find((c) => c.category === "Freelance");
    assert.deepEqual(freelanceCat, { category: "Freelance", total: 560, count: 1, prevTotal: 700, deltaPct: -20 });

    const investmentsCat = s.incomeByCategory.find((c) => c.category === "Investments");
    assert.deepEqual(investmentsCat, { category: "Investments", total: 250.5, count: 1, prevTotal: 0, deltaPct: null });
  });

  it("supports full Goals CRUD including optional target_date and fund increments", async () => {
    const created = await api("/api/goals", {
      method: "POST",
      token: tokenA,
      body: {
        title: "Emergency Fund",
        target_amount: 10000,
        current_amount: 2500,
        target_date: "2027-12-31",
        icon: "shield",
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.goal.title, "Emergency Fund");
    assert.equal(created.data.goal.current_amount, 2500);
    assert.equal(created.data.goal.target_date, "2027-12-31");
    userAGoalId = created.data.goal.id;

    const noDateGoal = await api("/api/goals", {
      method: "POST",
      token: tokenA,
      body: {
        title: "New Laptop",
        target_amount: 2000,
      },
    });
    assert.equal(noDateGoal.status, 201);
    assert.equal(noDateGoal.data.goal.current_amount, 0);
    assert.equal(noDateGoal.data.goal.target_date, null);
    assert.equal(noDateGoal.data.goal.icon, "target");

    const updated = await api(`/api/goals/${userAGoalId}`, {
      method: "PUT",
      token: tokenA,
      body: {
        title: "Emergency Fund",
        target_amount: 10000,
        current_amount: 3250.5,
        target_date: "2027-12-31",
        icon: "shield",
      },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.goal.current_amount, 3250.5);

    const list = await api("/api/goals", { token: tokenA });
    assert.equal(list.status, 200);
    assert.equal(list.data.goals.length, 2);

    const del = await api(`/api/goals/${noDateGoal.data.goal.id}`, {
      method: "DELETE",
      token: tokenA,
    });
    assert.equal(del.status, 200);
    assert.equal(del.data.deleted, true);
  });

  it("supports Budgets upsert, live monthly spent_amount join, update, and delete", async () => {
    const foodBudget = await api("/api/budgets?month=2026-11", {
      method: "POST",
      token: tokenA,
      body: { category: "Food", limit_amount: 600 },
    });
    assert.equal(foodBudget.status, 201);
    assert.equal(foodBudget.data.budget.category, "Food");
    assert.equal(foodBudget.data.budget.limit_amount, 600);
    assert.equal(foodBudget.data.budget.spent_amount, 500);
    userABudgetId = foodBudget.data.budget.id;

    // Upsert same category updates limit_amount without creating duplicate
    const upserted = await api("/api/budgets?month=2026-11", {
      method: "POST",
      token: tokenA,
      body: { category: "Food", limit_amount: 750 },
    });
    assert.equal(upserted.status, 201);
    assert.equal(upserted.data.budget.id, userABudgetId);
    assert.equal(upserted.data.budget.limit_amount, 750);
    assert.equal(upserted.data.budget.spent_amount, 500);

    const transportBudget = await api("/api/budgets?month=2026-11", {
      method: "POST",
      token: tokenA,
      body: { category: "Transport", limit_amount: 150 },
    });
    assert.equal(transportBudget.status, 201);

    const listNov = await api("/api/budgets?month=2026-11", { token: tokenA });
    assert.equal(listNov.status, 200);
    assert.equal(listNov.data.month, "2026-11");
    assert.equal(listNov.data.budgets.length, 2);
    const novFood = listNov.data.budgets.find((b) => b.category === "Food");
    const novTransport = listNov.data.budgets.find((b) => b.category === "Transport");
    assert.equal(novFood.limit_amount, 750);
    assert.equal(novFood.spent_amount, 500);
    assert.equal(novTransport.spent_amount, 75);

    // October should join October's spend (Food=400, Transport=100)
    const listOct = await api("/api/budgets?month=2026-10", { token: tokenA });
    assert.equal(listOct.status, 200);
    assert.equal(listOct.data.budgets.find((b) => b.category === "Food").spent_amount, 400);
    assert.equal(listOct.data.budgets.find((b) => b.category === "Transport").spent_amount, 100);

    // PUT update + conflict check
    const conflict = await api(`/api/budgets/${transportBudget.data.budget.id}`, {
      method: "PUT",
      token: tokenA,
      body: { category: "Food", limit_amount: 300 },
    });
    assert.equal(conflict.status, 409);

    const edited = await api(`/api/budgets/${transportBudget.data.budget.id}?month=2026-11`, {
      method: "PUT",
      token: tokenA,
      body: { category: "Transport", limit_amount: 200 },
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.data.budget.limit_amount, 200);
    assert.equal(edited.data.budget.spent_amount, 75);

    const del = await api(`/api/budgets/${transportBudget.data.budget.id}`, {
      method: "DELETE",
      token: tokenA,
    });
    assert.equal(del.status, 200);
    assert.equal(del.data.deleted, true);
  });

  it("enforces strict IDOR protection across expenses, goals, budgets, and summaries", async () => {
    const expPut = await api(`/api/expenses/${userAExpenseId}`, {
      method: "PUT",
      token: tokenB,
      body: {
        title: "Hijack",
        amount: 1,
        type: "expense",
        category: "Food",
        expense_date: "2026-11-01",
      },
    });
    assert.equal(expPut.status, 404);

    const expDel = await api(`/api/expenses/${userAExpenseId}`, { method: "DELETE", token: tokenB });
    assert.equal(expDel.status, 404);

    const goalPut = await api(`/api/goals/${userAGoalId}`, {
      method: "PUT",
      token: tokenB,
      body: { title: "Hijack", target_amount: 100, current_amount: 50 },
    });
    assert.equal(goalPut.status, 404);

    const goalDel = await api(`/api/goals/${userAGoalId}`, { method: "DELETE", token: tokenB });
    assert.equal(goalDel.status, 404);

    const budgetPut = await api(`/api/budgets/${userABudgetId}`, {
      method: "PUT",
      token: tokenB,
      body: { category: "Food", limit_amount: 999 },
    });
    assert.equal(budgetPut.status, 404);

    const budgetDel = await api(`/api/budgets/${userABudgetId}`, { method: "DELETE", token: tokenB });
    assert.equal(budgetDel.status, 404);

    // User B lists and summary must be completely empty
    const [bExpenses, bSummary, bGoals, bBudgets] = await Promise.all([
      api("/api/expenses", { token: tokenB }),
      api("/api/expenses/summary?month=2026-11", { token: tokenB }),
      api("/api/goals", { token: tokenB }),
      api("/api/budgets?month=2026-11", { token: tokenB }),
    ]);
    assert.equal(bExpenses.data.expenses.length, 0);
    assert.equal(bSummary.data.total, 0);
    assert.equal(bSummary.data.balance, 0);
    assert.equal(bGoals.data.goals.length, 0);
    assert.equal(bBudgets.data.budgets.length, 0);
  });
});
