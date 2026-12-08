import { AsyncLocalStorage } from "node:async_hooks";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { createExpenseStore } from "../data/expenseLedger.js";
import {
  calculateBudgetStatus,
  calculateCategoryExpenses,
  calculateExpenseBreakdown,
  calculateTotalExpenses,
  recordExpense,
} from "../domain/expenseAnalytics.js";

/**
 * Application-level authorization context governing in-memory expense writes.
 * Prompt text cannot grant write permission; only server-validated request flags can.
 */
export const expenseAuthContext = new AsyncLocalStorage();

function logToolCall(toolName, input) {
  console.log(`[Tool Executed] ${toolName}`, JSON.stringify(input ?? {}));
}

/**
 * Create the 4 required read-only expense tools plus the auth-guarded bonus add_expense tool.
 */
export function createExpenseTools(store = createExpenseStore()) {
  const getTotalExpensesTool = tool(
    async (input) => {
      logToolCall("get_total_expenses", input);
      return JSON.stringify(calculateTotalExpenses(store));
    },
    {
      name: "get_total_expenses",
      description:
        "Get the total expenditure in INR and transaction count across all expenses for the simulated month.",
      schema: z.object({}),
    },
  );

  const getCategoryExpensesTool = tool(
    async (input) => {
      logToolCall("get_category_expenses", input);
      return JSON.stringify(calculateCategoryExpenses(store, input.category));
    },
    {
      name: "get_category_expenses",
      description:
        "Get total expenditure in INR and transaction count for a specific expense category (case-insensitive). Returns not-found details if no expenses exist for that category.",
      schema: z.object({
        category: z
          .string()
          .trim()
          .min(1)
          .describe("Expense category name to look up, such as food, travel, shopping, entertainment, or utilities"),
      }),
    },
  );

  const getExpenseBreakdownTool = tool(
    async (input) => {
      logToolCall("get_expense_breakdown", input);
      return JSON.stringify(calculateExpenseBreakdown(store));
    },
    {
      name: "get_expense_breakdown",
      description:
        "Get spending grouped by category in INR sorted from highest to lowest, plus the highest spending category and overall total. Use this for category comparisons and grounded cost-reduction suggestions.",
      schema: z.object({}),
    },
  );

  const getBudgetStatusTool = tool(
    async (input) => {
      logToolCall("get_budget_status", input);
      return JSON.stringify(
        calculateBudgetStatus(
          store,
          store.getMonthlyBudget(),
          input.proposedAdditionalSpend,
        ),
      );
    },
    {
      name: "get_budget_status",
      description:
        "Get the monthly budget, total spending, and remaining balance in INR. Optionally pass proposedAdditionalSpend (a non-negative finite number) to deterministically compute whether a planned purchase stays within budget or exceeds it.",
      schema: z.object({
        proposedAdditionalSpend: z
          .number()
          .finite()
          .nonnegative()
          .optional()
          .describe("Optional planned additional spend in INR to test against the remaining budget"),
      }),
    },
  );

  const addExpenseTool = tool(
    async (input) => {
      logToolCall("add_expense", input);

      const authStore = expenseAuthContext.getStore();
      if (authStore?.allowWrite !== true) {
        return JSON.stringify({
          added: false,
          authorized: false,
          error:
            "Write denied: adding an expense requires explicit application-level user authorization (authorizeExpenseWrite: true). No changes were made to the in-memory ledger.",
        });
      }

      const result = recordExpense(store, input.category, input.amount);
      return JSON.stringify({
        authorized: true,
        ...result,
      });
    },
    {
      name: "add_expense",
      description:
        "Record a new expense in the in-memory monthly ledger when the user explicitly requests adding an expense. Enforces application-level user authorization before mutating data; changes are in-memory only and reset on server restart.",
      schema: z.object({
        category: z
          .string()
          .trim()
          .min(1)
          .describe("Non-empty expense category name (e.g., food, travel, shopping, entertainment, utilities)"),
        amount: z
          .number()
          .finite()
          .positive()
          .describe("Positive finite expense amount in INR"),
      }),
    },
  );

  const tools = [
    getTotalExpensesTool,
    getCategoryExpensesTool,
    getExpenseBreakdownTool,
    getBudgetStatusTool,
    addExpenseTool,
  ];

  return {
    store,
    tools,
    getTotalExpensesTool,
    getCategoryExpensesTool,
    getExpenseBreakdownTool,
    getBudgetStatusTool,
    addExpenseTool,
  };
}

export const defaultExpenseStore = createExpenseStore();

const defaultToolset = createExpenseTools(defaultExpenseStore);

export const getTotalExpensesTool = defaultToolset.getTotalExpensesTool;
export const getCategoryExpensesTool = defaultToolset.getCategoryExpensesTool;
export const getExpenseBreakdownTool = defaultToolset.getExpenseBreakdownTool;
export const getBudgetStatusTool = defaultToolset.getBudgetStatusTool;
export const addExpenseTool = defaultToolset.addExpenseTool;
export const expenseTools = defaultToolset.tools;
