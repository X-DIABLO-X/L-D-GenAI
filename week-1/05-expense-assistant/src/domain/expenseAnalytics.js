import { CURRENCY, MONTHLY_BUDGET } from "../data/expenseLedger.js";

function roundCurrency(value) {
  const rounded = Number(value.toFixed(6));
  return rounded === 0 ? 0 : rounded;
}

function resolveLedgerEntries(ledgerOrStore) {
  if (Array.isArray(ledgerOrStore)) {
    return ledgerOrStore;
  }

  if (ledgerOrStore && typeof ledgerOrStore.getExpenses === "function") {
    return ledgerOrStore.getExpenses();
  }

  throw new TypeError("Expected an array of expense entries or an expense store.");
}

function normalizeCategory(category) {
  if (typeof category !== "string" || !category.trim()) {
    throw new TypeError("Category must be a non-empty string.");
  }

  return category.trim().toLowerCase();
}

function assertNonNegativeFiniteNumber(value, fieldName) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${fieldName} must be a finite non-negative number.`);
  }
}

function assertPositiveFiniteNumber(value, fieldName) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${fieldName} must be a positive finite number.`);
  }
}

/**
 * Calculate total expenses and transaction count across a ledger without mutating it.
 */
export function calculateTotalExpenses(ledger) {
  const entries = resolveLedgerEntries(ledger);
  const total = entries.reduce((sum, entry) => sum + entry.amount, 0);

  return {
    currency: CURRENCY,
    totalExpenses: roundCurrency(total),
    transactionCount: entries.length,
  };
}

/**
 * Calculate total spending for a single category using a case-insensitive trimmed match.
 */
export function calculateCategoryExpenses(ledger, category) {
  const entries = resolveLedgerEntries(ledger);
  const targetCategory = normalizeCategory(category);

  const availableCategories = [];
  const seenCategories = new Set();
  const matchingEntries = [];

  for (const entry of entries) {
    const entryCategory = normalizeCategory(entry.category);
    if (!seenCategories.has(entryCategory)) {
      seenCategories.add(entryCategory);
      availableCategories.push(entryCategory);
    }

    if (entryCategory === targetCategory) {
      matchingEntries.push(entry);
    }
  }

  if (matchingEntries.length === 0) {
    return {
      found: false,
      currency: CURRENCY,
      category: targetCategory,
      total: 0,
      transactionCount: 0,
      availableCategories,
      message: "No expenses recorded for this category.",
    };
  }

  const total = matchingEntries.reduce((sum, entry) => sum + entry.amount, 0);

  return {
    found: true,
    currency: CURRENCY,
    category: targetCategory,
    total: roundCurrency(total),
    transactionCount: matchingEntries.length,
  };
}

/**
 * Group expenses by category, sort descending by amount, and identify the highest category.
 */
export function calculateExpenseBreakdown(ledger) {
  const entries = resolveLedgerEntries(ledger);

  const groupedByCategory = entries.reduce((acc, entry) => {
    const categoryKey = normalizeCategory(entry.category);
    const existing = acc.get(categoryKey);

    if (existing) {
      existing.total += entry.amount;
      existing.transactionCount += 1;
    } else {
      acc.set(categoryKey, {
        category: categoryKey,
        total: entry.amount,
        transactionCount: 1,
      });
    }

    return acc;
  }, new Map());

  const totalExpenses = roundCurrency(
    entries.reduce((sum, entry) => sum + entry.amount, 0),
  );

  const breakdown = Array.from(groupedByCategory.values())
    .map((group) => {
      const roundedTotal = roundCurrency(group.total);
      const sharePercentage =
        totalExpenses > 0 ? roundCurrency((roundedTotal / totalExpenses) * 100) : 0;

      return {
        category: group.category,
        total: roundedTotal,
        transactionCount: group.transactionCount,
        sharePercentage,
      };
    })
    .sort((a, b) => b.total - a.total);

  return {
    currency: CURRENCY,
    totalExpenses,
    transactionCount: entries.length,
    highestCategory: breakdown.length > 0 ? { ...breakdown[0] } : null,
    breakdown,
  };
}

/**
 * Calculate monthly budget status and optional deterministic projection for a planned purchase.
 */
export function calculateBudgetStatus(
  ledger,
  monthlyBudget = MONTHLY_BUDGET,
  proposedAdditionalSpend,
) {
  assertNonNegativeFiniteNumber(monthlyBudget, "monthlyBudget");

  if (proposedAdditionalSpend !== undefined) {
    assertNonNegativeFiniteNumber(proposedAdditionalSpend, "proposedAdditionalSpend");
  }

  const { totalExpenses } = calculateTotalExpenses(ledger);
  const remainingBalance = roundCurrency(monthlyBudget - totalExpenses);
  const isOverBudget = remainingBalance < 0;
  const overBudgetBy = isOverBudget ? roundCurrency(Math.abs(remainingBalance)) : 0;
  const utilizationPercentage =
    monthlyBudget > 0 ? roundCurrency((totalExpenses / monthlyBudget) * 100) : null;

  const baseStatus = {
    currency: CURRENCY,
    monthlyBudget: roundCurrency(monthlyBudget),
    totalExpenses,
    remainingBalance,
    isOverBudget,
    overBudgetBy,
    utilizationPercentage,
  };

  if (proposedAdditionalSpend === undefined) {
    return baseStatus;
  }

  const normalizedProposed = roundCurrency(proposedAdditionalSpend);
  const projectedTotal = roundCurrency(totalExpenses + normalizedProposed);
  const remainingAfterProposed = roundCurrency(monthlyBudget - projectedTotal);
  const withinBudget = projectedTotal <= monthlyBudget;
  const exceedsBy = withinBudget ? 0 : roundCurrency(projectedTotal - monthlyBudget);

  return {
    ...baseStatus,
    proposedAdditionalSpend: normalizedProposed,
    projectedTotal,
    remainingAfterProposed,
    withinBudget,
    exceedsBy,
  };
}

/**
 * Validate and append a new expense into a mutable in-memory store.
 */
export function recordExpense(store, category, amount) {
  if (!store || typeof store.addEntry !== "function" || typeof store.getExpenses !== "function") {
    throw new TypeError("A valid expense store is required to record an expense.");
  }

  const normalizedCategory = normalizeCategory(category);
  assertPositiveFiniteNumber(amount, "amount");
  const normalizedAmount = roundCurrency(amount);

  const addedExpense = store.addEntry({
    category: normalizedCategory,
    amount: normalizedAmount,
  });

  const monthlyBudget =
    typeof store.getMonthlyBudget === "function" ? store.getMonthlyBudget() : MONTHLY_BUDGET;
  const updatedExpenses = store.getExpenses();
  const categorySummary = calculateCategoryExpenses(updatedExpenses, normalizedCategory);
  const budgetSummary = calculateBudgetStatus(updatedExpenses, monthlyBudget);

  return {
    added: true,
    expense: addedExpense,
    currency: CURRENCY,
    categoryTotal: categorySummary.total,
    totalExpenses: budgetSummary.totalExpenses,
    monthlyBudget: budgetSummary.monthlyBudget,
    remainingBalance: budgetSummary.remainingBalance,
    persistence: "in-memory",
    note: "Expense recorded in the in-memory ledger only; changes reset when the server restarts.",
  };
}
