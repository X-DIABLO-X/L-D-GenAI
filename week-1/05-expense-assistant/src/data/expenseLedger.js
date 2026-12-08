export const CURRENCY = "INR";
export const MONTHLY_BUDGET = 20000;

const RAW_STARTER_EXPENSES = [
  { id: 1, category: "food", amount: 450 },
  { id: 2, category: "travel", amount: 1200 },
  { id: 3, category: "shopping", amount: 2500 },
  { id: 4, category: "food", amount: 800 },
  { id: 5, category: "entertainment", amount: 1500 },
  { id: 6, category: "travel", amount: 600 },
  { id: 7, category: "food", amount: 950 },
  { id: 8, category: "shopping", amount: 3000 },
  { id: 9, category: "utilities", amount: 1800 },
  { id: 10, category: "entertainment", amount: 700 },
];

/**
 * Deeply frozen starter expense entries for one simulated month (total: 13,500 INR).
 */
export const STARTER_EXPENSES = Object.freeze(
  RAW_STARTER_EXPENSES.map((expense) => Object.freeze({ ...expense })),
);

function cloneExpenseEntry(entry) {
  if (!entry || typeof entry !== "object") {
    throw new TypeError("Each expense entry must be an object.");
  }

  if (typeof entry.id !== "number" || !Number.isInteger(entry.id) || entry.id <= 0) {
    throw new RangeError("Each expense entry must have a positive integer id.");
  }

  if (typeof entry.category !== "string" || !entry.category.trim()) {
    throw new TypeError("Each expense entry must have a non-empty category string.");
  }

  if (typeof entry.amount !== "number" || !Number.isFinite(entry.amount) || entry.amount <= 0) {
    throw new RangeError("Each expense entry must have a positive finite numeric amount.");
  }

  return Object.freeze({
    id: entry.id,
    category: entry.category.trim().toLowerCase(),
    amount: entry.amount,
  });
}

/**
 * Create an isolated in-memory expense store initialized from cloned starter entries.
 * Read-only callers receive fresh copies so the internal ledger cannot be mutated externally.
 */
export function createExpenseStore(
  initialExpenses = STARTER_EXPENSES,
  monthlyBudget = MONTHLY_BUDGET,
) {
  if (!Array.isArray(initialExpenses)) {
    throw new TypeError("initialExpenses must be an array.");
  }

  if (typeof monthlyBudget !== "number" || !Number.isFinite(monthlyBudget) || monthlyBudget < 0) {
    throw new RangeError("monthlyBudget must be a finite non-negative number.");
  }

  const entries = initialExpenses.map(cloneExpenseEntry);
  let nextId = entries.reduce((maxId, entry) => Math.max(maxId, entry.id), 0) + 1;

  return {
    getExpenses() {
      return entries.map((entry) => Object.freeze({ ...entry }));
    },

    getMonthlyBudget() {
      return monthlyBudget;
    },

    addEntry({ category, amount }) {
      if (typeof category !== "string" || !category.trim()) {
        throw new TypeError("category must be a non-empty string.");
      }

      if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
        throw new RangeError("amount must be a positive finite number.");
      }

      const addedEntry = Object.freeze({
        id: nextId,
        category: category.trim().toLowerCase(),
        amount,
      });

      nextId += 1;
      entries.push(addedEntry);
      return { ...addedEntry };
    },
  };
}
