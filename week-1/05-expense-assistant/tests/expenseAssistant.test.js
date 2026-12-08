import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CURRENCY,
  MONTHLY_BUDGET,
  STARTER_EXPENSES,
  createExpenseStore,
} from "../src/data/expenseLedger.js";
import {
  calculateBudgetStatus,
  calculateCategoryExpenses,
  calculateExpenseBreakdown,
  calculateTotalExpenses,
  recordExpense,
} from "../src/domain/expenseAnalytics.js";
import {
  createExpenseTools,
  expenseAuthContext,
} from "../src/tools/expenseTools.js";
import {
  createExpenseAgent,
  extractAssistantText,
} from "../src/ai/expenseAgent.js";
import { createServer } from "../src/http/createServer.js";

async function withTestServer(assistant, run) {
  const app = createServer({ assistant });
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await run(baseUrl);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

describe("expenseLedger", () => {
  it("freezes starter dataset and isolates store copies from external mutation", () => {
    assert.equal(CURRENCY, "INR");
    assert.equal(MONTHLY_BUDGET, 20000);
    assert.equal(STARTER_EXPENSES.length, 10);
    assert.equal(Object.isFrozen(STARTER_EXPENSES), true);
    for (const item of STARTER_EXPENSES) {
      assert.equal(Object.isFrozen(item), true);
    }

    const store = createExpenseStore();
    const copy = store.getExpenses();
    assert.equal(copy.length, 10);
    assert.throws(() => {
      copy[0].amount = 999999;
    }, TypeError);

    copy.push({ id: 99, category: "food", amount: 5000 });
    assert.equal(store.getExpenses().length, 10);
  });
});

describe("expenseAnalytics deterministic calculations", () => {
  it("matches every reference category total, overall total, and remaining budget", () => {
    const total = calculateTotalExpenses(STARTER_EXPENSES);
    assert.deepEqual(total, {
      currency: "INR",
      totalExpenses: 13500,
      transactionCount: 10,
    });

    const expectedCategories = [
      ["food", 2200, 3],
      [" Food ", 2200, 3],
      ["travel", 1800, 2],
      ["TRAVEL", 1800, 2],
      ["shopping", 5500, 2],
      ["entertainment", 2200, 2],
      ["utilities", 1800, 1],
    ];

    for (const [inputCategory, expectedTotal, expectedCount] of expectedCategories) {
      const result = calculateCategoryExpenses(STARTER_EXPENSES, inputCategory);
      assert.equal(result.found, true);
      assert.equal(result.currency, "INR");
      assert.equal(result.category, inputCategory.trim().toLowerCase());
      assert.equal(result.total, expectedTotal);
      assert.equal(result.transactionCount, expectedCount);
    }

    const breakdown = calculateExpenseBreakdown(STARTER_EXPENSES);
    assert.equal(breakdown.currency, "INR");
    assert.equal(breakdown.totalExpenses, 13500);
    assert.equal(breakdown.transactionCount, 10);
    assert.equal(breakdown.highestCategory.category, "shopping");
    assert.equal(breakdown.highestCategory.total, 5500);
    assert.deepEqual(
      breakdown.breakdown.map((item) => [item.category, item.total]),
      [
        ["shopping", 5500],
        ["food", 2200],
        ["entertainment", 2200],
        ["travel", 1800],
        ["utilities", 1800],
      ],
    );

    const budget = calculateBudgetStatus(STARTER_EXPENSES, MONTHLY_BUDGET);
    assert.equal(budget.currency, "INR");
    assert.equal(budget.monthlyBudget, 20000);
    assert.equal(budget.totalExpenses, 13500);
    assert.equal(budget.remainingBalance, 6500);
    assert.equal(budget.isOverBudget, false);
    assert.equal(budget.overBudgetBy, 0);
  });

  it("computes deterministic proposed-spend budget projections", () => {
    const exceeded = calculateBudgetStatus(STARTER_EXPENSES, MONTHLY_BUDGET, 8000);
    assert.equal(exceeded.projectedTotal, 21500);
    assert.equal(exceeded.remainingAfterProposed, -1500);
    assert.equal(exceeded.withinBudget, false);
    assert.equal(exceeded.exceedsBy, 1500);

    const exactBoundary = calculateBudgetStatus(STARTER_EXPENSES, MONTHLY_BUDGET, 6500);
    assert.equal(exactBoundary.projectedTotal, 20000);
    assert.equal(exactBoundary.remainingAfterProposed, 0);
    assert.equal(exactBoundary.withinBudget, true);
    assert.equal(exactBoundary.exceedsBy, 0);

    const zeroAdditional = calculateBudgetStatus(STARTER_EXPENSES, MONTHLY_BUDGET, 0);
    assert.equal(zeroAdditional.projectedTotal, 13500);
    assert.equal(zeroAdditional.remainingAfterProposed, 6500);
    assert.equal(zeroAdditional.withinBudget, true);
    assert.equal(zeroAdditional.exceedsBy, 0);
  });

  it("handles unknown categories, empty ledgers, and over-budget ledgers cleanly", () => {
    const unknown = calculateCategoryExpenses(STARTER_EXPENSES, "rent");
    assert.deepEqual(unknown, {
      found: false,
      currency: "INR",
      category: "rent",
      total: 0,
      transactionCount: 0,
      availableCategories: ["food", "travel", "shopping", "entertainment", "utilities"],
      message: "No expenses recorded for this category.",
    });

    assert.deepEqual(calculateTotalExpenses([]), {
      currency: "INR",
      totalExpenses: 0,
      transactionCount: 0,
    });

    assert.deepEqual(calculateCategoryExpenses([], "food"), {
      found: false,
      currency: "INR",
      category: "food",
      total: 0,
      transactionCount: 0,
      availableCategories: [],
      message: "No expenses recorded for this category.",
    });

    assert.deepEqual(calculateExpenseBreakdown([]), {
      currency: "INR",
      totalExpenses: 0,
      transactionCount: 0,
      highestCategory: null,
      breakdown: [],
    });

    const emptyBudget = calculateBudgetStatus([], MONTHLY_BUDGET);
    assert.equal(emptyBudget.totalExpenses, 0);
    assert.equal(emptyBudget.remainingBalance, 20000);
    assert.equal(emptyBudget.isOverBudget, false);

    const overBudget = calculateBudgetStatus(
      [{ id: 1, category: "shopping", amount: 22500 }],
      MONTHLY_BUDGET,
    );
    assert.equal(overBudget.remainingBalance, -2500);
    assert.equal(overBudget.isOverBudget, true);
    assert.equal(overBudget.overBudgetBy, 2500);
  });

  it("validates inputs and appends in-memory expenses without mutating starter data", () => {
    const store = createExpenseStore();

    assert.throws(() => recordExpense(store, "   ", 100), TypeError);
    assert.throws(() => recordExpense(store, "food", 0), RangeError);
    assert.throws(() => recordExpense(store, "food", -50), RangeError);
    assert.throws(() => recordExpense(store, "food", Number.POSITIVE_INFINITY), RangeError);
    assert.throws(() => recordExpense(store, "food", "100"), RangeError);

    const recorded = recordExpense(store, "  Health ", 1250);
    assert.equal(recorded.added, true);
    assert.deepEqual(recorded.expense, { id: 11, category: "health", amount: 1250 });
    assert.equal(recorded.categoryTotal, 1250);
    assert.equal(recorded.totalExpenses, 14750);
    assert.equal(recorded.remainingBalance, 5250);
    assert.equal(recorded.persistence, "in-memory");
    assert.match(recorded.note, /reset/i);

    assert.equal(STARTER_EXPENSES.length, 10);
    assert.equal(calculateTotalExpenses(STARTER_EXPENSES).totalExpenses, 13500);
  });
});

describe("expenseTools Zod validation and application-level authorization", () => {
  it("invokes all 4 read-only tools and validates schemas", async () => {
    const store = createExpenseStore();
    const {
      getTotalExpensesTool,
      getCategoryExpensesTool,
      getExpenseBreakdownTool,
      getBudgetStatusTool,
    } = createExpenseTools(store);

    const totalPayload = JSON.parse(await getTotalExpensesTool.invoke({}));
    assert.equal(totalPayload.totalExpenses, 13500);
    assert.equal(totalPayload.transactionCount, 10);

    const foodPayload = JSON.parse(
      await getCategoryExpensesTool.invoke({ category: "Food" }),
    );
    assert.equal(foodPayload.found, true);
    assert.equal(foodPayload.total, 2200);

    const rentPayload = JSON.parse(
      await getCategoryExpensesTool.invoke({ category: "rent" }),
    );
    assert.equal(rentPayload.found, false);
    assert.equal(rentPayload.total, 0);

    await assert.rejects(async () => getCategoryExpensesTool.invoke({ category: "   " }));

    const breakdownPayload = JSON.parse(await getExpenseBreakdownTool.invoke({}));
    assert.equal(breakdownPayload.highestCategory.category, "shopping");
    assert.equal(breakdownPayload.highestCategory.total, 5500);
    assert.equal(breakdownPayload.breakdown.length, 5);

    const budgetPayload = JSON.parse(await getBudgetStatusTool.invoke({}));
    assert.equal(budgetPayload.remainingBalance, 6500);

    const proposedPayload = JSON.parse(
      await getBudgetStatusTool.invoke({ proposedAdditionalSpend: 8000 }),
    );
    assert.equal(proposedPayload.projectedTotal, 21500);
    assert.equal(proposedPayload.withinBudget, false);
    assert.equal(proposedPayload.exceedsBy, 1500);

    await assert.rejects(async () =>
      getBudgetStatusTool.invoke({ proposedAdditionalSpend: -10 }),
    );
  });

  it("enforces Zod validation and AsyncLocalStorage authorization on add_expense", async () => {
    const store = createExpenseStore();
    const { addExpenseTool } = createExpenseTools(store);

    await assert.rejects(async () =>
      expenseAuthContext.run({ allowWrite: true }, () =>
        addExpenseTool.invoke({ category: "   ", amount: 500 }),
      ),
    );
    await assert.rejects(async () =>
      expenseAuthContext.run({ allowWrite: true }, () =>
        addExpenseTool.invoke({ category: "food", amount: 0 }),
      ),
    );
    await assert.rejects(async () =>
      expenseAuthContext.run({ allowWrite: true }, () =>
        addExpenseTool.invoke({ category: "food", amount: -100 }),
      ),
    );
    await assert.rejects(async () =>
      expenseAuthContext.run({ allowWrite: true }, () =>
        addExpenseTool.invoke({ category: "food", amount: Number.POSITIVE_INFINITY }),
      ),
    );
    await assert.rejects(async () =>
      expenseAuthContext.run({ allowWrite: true }, () =>
        addExpenseTool.invoke({ category: "food", amount: "200" }),
      ),
    );

    const noContextResult = JSON.parse(
      await addExpenseTool.invoke({ category: "food", amount: 500 }),
    );
    assert.equal(noContextResult.added, false);
    assert.equal(noContextResult.authorized, false);
    assert.equal(calculateTotalExpenses(store).totalExpenses, 13500);

    const deniedResult = JSON.parse(
      await expenseAuthContext.run({ allowWrite: false }, () =>
        addExpenseTool.invoke({ category: "food", amount: 500 }),
      ),
    );
    assert.equal(deniedResult.added, false);
    assert.equal(deniedResult.authorized, false);
    assert.equal(calculateTotalExpenses(store).totalExpenses, 13500);

    const allowedResult = JSON.parse(
      await expenseAuthContext.run({ allowWrite: true }, () =>
        addExpenseTool.invoke({ category: "Food", amount: 500 }),
      ),
    );
    assert.equal(allowedResult.added, true);
    assert.equal(allowedResult.authorized, true);
    assert.deepEqual(allowedResult.expense, { id: 11, category: "food", amount: 500 });
    assert.equal(allowedResult.categoryTotal, 2700);
    assert.equal(allowedResult.totalExpenses, 14000);
    assert.equal(allowedResult.remainingBalance, 6000);
    assert.match(allowedResult.note, /reset/i);
    assert.equal(calculateTotalExpenses(STARTER_EXPENSES).totalExpenses, 13500);
  });
});

describe("expenseAgent context and text extraction", () => {
  it("requires GEMINI_API_KEY when initializing the real agent", () => {
    assert.throws(
      () => createExpenseAgent({ apiKey: "   " }),
      /GEMINI_API_KEY/,
    );
  });

  it("extracts text from string and structured message blocks cleanly", () => {
    assert.equal(
      extractAssistantText({
        messages: [{ role: "assistant", content: "  Total spent is INR 13,500.  " }],
      }),
      "Total spent is INR 13,500.",
    );

    assert.equal(
      extractAssistantText({
        messages: [
          {
            type: "ai",
            content: [
              { type: "thinking", thinking: "hidden" },
              { type: "text", text: "Shopping is highest " },
              { type: "text", text: "at INR 5,500." },
            ],
          },
        ],
      }),
      "Shopping is highest at INR 5,500.",
    );

    assert.equal(
      extractAssistantText({
        messages: [{ type: "tool", content: "{\"total\":13500}" }],
      }),
      "",
    );
  });

  it("propagates authorizeExpenseWrite into expenseAuthContext during invoke", async () => {
    const observedPermissions = [];
    const mockAgent = {
      async invoke() {
        observedPermissions.push(expenseAuthContext.getStore()?.allowWrite);
        return {
          messages: [{ type: "ai", content: "Done." }],
        };
      },
    };

    const assistant = createExpenseAgent({ agent: mockAgent });
    await assistant.ask("Log 500 for food");
    await assistant.ask("Log 500 for food", { authorizeExpenseWrite: false });
    await assistant.ask("Log 500 for food", { authorizeExpenseWrite: true });

    assert.deepEqual(observedPermissions, [false, false, true]);
  });
});

describe("HTTP server endpoints", () => {
  it("serves GET /health and validates POST /expenses/chat contracts", async () => {
    const calls = [];
    const mockAssistant = {
      async ask(prompt, options) {
        calls.push({ prompt, options });
        return "Shopping is highest at INR 5,500; INR 6,500 remains.";
      },
    };

    await withTestServer(mockAssistant, async (baseUrl) => {
      const healthRes = await fetch(`${baseUrl}/health`);
      assert.equal(healthRes.status, 200);
      assert.deepEqual(await healthRes.json(), {
        status: "ok",
        service: "expense-assistant",
      });

      const okRes = await fetch(`${baseUrl}/expenses/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Where am I spending the most money and how much budget is left?",
        }),
      });
      assert.equal(okRes.status, 200);
      assert.deepEqual(await okRes.json(), {
        response: "Shopping is highest at INR 5,500; INR 6,500 remains.",
      });

      const authRes = await fetch(`${baseUrl}/expenses/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Add INR 500 for food",
          authorizeExpenseWrite: true,
        }),
      });
      assert.equal(authRes.status, 200);
      assert.equal(calls.length, 2);
      assert.equal(calls[0].options.authorizeExpenseWrite, false);
      assert.equal(calls[1].options.authorizeExpenseWrite, true);

      const badPrompts = [{}, { prompt: "" }, { prompt: "   " }, { prompt: 123 }];
      for (const payload of badPrompts) {
        const res = await fetch(`${baseUrl}/expenses/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        assert.equal(res.status, 400);
        const body = await res.json();
        assert.equal(typeof body.error, "string");
      }

      for (const invalidFlag of ["true", 1, null]) {
        const res = await fetch(`${baseUrl}/expenses/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: "Add INR 500 for food",
            authorizeExpenseWrite: invalidFlag,
          }),
        });
        assert.equal(res.status, 400);
        const body = await res.json();
        assert.equal(typeof body.error, "string");
      }

      const malformedRes = await fetch(`${baseUrl}/expenses/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad json",
      });
      assert.equal(malformedRes.status, 400);
      assert.equal(typeof (await malformedRes.json()).error, "string");

      assert.equal(calls.length, 2);
    });
  });

  it("returns 502 when assistant returns empty text or throws", async () => {
    await withTestServer(
      {
        async ask() {
          return "   ";
        },
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/expenses/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: "How much have I spent?" }),
        });
        assert.equal(res.status, 502);
        assert.equal(typeof (await res.json()).error, "string");
      },
    );

    await withTestServer(
      {
        async ask() {
          throw new Error("Upstream timeout");
        },
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/expenses/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: "How much have I spent?" }),
        });
        assert.equal(res.status, 502);
        assert.equal(typeof (await res.json()).error, "string");
      },
    );
  });
});
