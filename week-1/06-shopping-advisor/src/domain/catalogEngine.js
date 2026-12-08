import { STORE_CURRENCY, STORE_PRODUCTS } from "../data/storeCatalog.js";

const CATEGORY_ALIASES = new Map([
  ["laptop", "laptop"],
  ["laptops", "laptop"],
  ["notebook", "laptop"],
  ["notebooks", "laptop"],
  ["accessory", "accessories"],
  ["accessories", "accessories"],
  ["peripheral", "accessories"],
  ["peripherals", "accessories"],
]);

/**
 * Normalizes free-form text for deterministic, case-insensitive comparison.
 */
export function normalizeText(value) {
  if (typeof value !== "string") {
    return "";
  }
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Normalizes product category names (including singular/plural aliases).
 */
export function normalizeCategory(category) {
  const normalized = normalizeText(category);
  return CATEGORY_ALIASES.get(normalized) ?? normalized;
}

/**
 * Safely parses a RAM specification string (e.g., "16GB") into a numeric GB count.
 * Returns null for missing values, non-GB strings, or accessories without RAM metadata.
 */
export function parseRamInGb(ramValue) {
  if (typeof ramValue === "number") {
    return Number.isFinite(ramValue) && ramValue > 0 ? ramValue : null;
  }
  if (typeof ramValue !== "string") {
    return null;
  }

  const match = ramValue.trim().match(/^(\d+(?:\.\d+)?)\s*gb$/i);
  if (!match) {
    return null;
  }

  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function formatProductRecord(product) {
  const formatted = {
    id: product.id,
    name: product.name,
    category: product.category,
    price: product.price,
    currency: STORE_CURRENCY,
    stock: product.stock,
    inStock: product.stock > 0,
  };

  if (product.ram !== undefined) {
    formatted.ram = product.ram;
    formatted.ramGB = parseRamInGb(product.ram);
  }

  return formatted;
}

function assertOptionalFiniteNumber(value, label, { allowZero }) {
  if (value === undefined) {
    return;
  }
  const valid =
    typeof value === "number" &&
    Number.isFinite(value) &&
    (allowZero ? value >= 0 : value > 0);
  if (!valid) {
    const comparator = allowZero ? "non-negative" : "positive";
    throw new RangeError(`${label} must be a finite ${comparator} number.`);
  }
}

/**
 * Looks up store products by normalized trimmed case-insensitive name.
 * Exact name matches take precedence; otherwise falls back to substring matching.
 */
export function findProductsByName(productName, catalog = STORE_PRODUCTS) {
  const normalizedQuery = normalizeText(productName);
  if (!normalizedQuery) {
    return [];
  }

  const exactMatches = catalog.filter(
    (item) => normalizeText(item.name) === normalizedQuery,
  );
  if (exactMatches.length > 0) {
    return exactMatches.map(formatProductRecord);
  }

  return catalog
    .filter((item) => normalizeText(item.name).includes(normalizedQuery))
    .map(formatProductRecord);
}

/**
 * Filters store products deterministically by category, inclusive maxPrice, and optional minRamGB.
 * Returns matched records with stock and inStock metadata so callers can disclose unavailability.
 */
export function filterStoreProducts(
  { category, maxPrice, minRamGB } = {},
  catalog = STORE_PRODUCTS,
) {
  assertOptionalFiniteNumber(maxPrice, "maxPrice", { allowZero: true });
  assertOptionalFiniteNumber(minRamGB, "minRamGB", { allowZero: false });

  let targetCategory = null;
  if (category !== undefined && category !== null) {
    if (typeof category !== "string" || !category.trim()) {
      return [];
    }
    targetCategory = normalizeCategory(category);
  }

  return catalog
    .filter((item) => {
      if (targetCategory && normalizeCategory(item.category) !== targetCategory) {
        return false;
      }

      if (maxPrice !== undefined && item.price > maxPrice) {
        return false;
      }

      if (minRamGB !== undefined) {
        const ramGb = parseRamInGb(item.ram);
        if (ramGb === null || ramGb < minRamGB) {
          return false;
        }
      }

      return true;
    })
    .map(formatProductRecord);
}

/**
 * Inspects stock availability for a product name and returns structured availability details.
 */
export function inspectProductStock(productName, catalog = STORE_PRODUCTS) {
  const displayQuery = typeof productName === "string" ? productName.trim() : "";
  const matches = findProductsByName(productName, catalog);

  if (matches.length === 0) {
    return {
      found: false,
      productName: displayQuery,
      stock: 0,
      inStock: false,
      availabilityMessage: displayQuery
        ? `Product "${displayQuery}" was not found in the store catalog.`
        : "A non-empty product name is required to check stock.",
    };
  }

  if (matches.length === 1) {
    const [product] = matches;
    const unitLabel = product.stock === 1 ? "unit" : "units";
    const availabilityMessage = product.inStock
      ? `${product.name} is in stock (${product.stock} ${unitLabel} available).`
      : `${product.name} is currently out of stock (0 units available).`;

    return {
      found: true,
      productName: product.name,
      stock: product.stock,
      inStock: product.inStock,
      price: product.price,
      currency: product.currency,
      availabilityMessage,
    };
  }

  const totalStock = matches.reduce((sum, item) => sum + item.stock, 0);
  const anyInStock = matches.some((item) => item.inStock);
  const details = matches
    .map(
      (item) =>
        `${item.name} (${item.inStock ? `${item.stock} in stock` : "out of stock"})`,
    )
    .join(", ");

  return {
    found: true,
    productName: matches.map((item) => item.name).join(", "),
    stock: totalStock,
    inStock: anyInStock,
    matches,
    availabilityMessage: `Multiple matching products found: ${details}.`,
  };
}

/**
 * Calculates a deterministic bundle quote in INR across selected items and quantities,
 * verifies stock sufficiency for each requested item, and compares total cost against maxBudget.
 */
export function calculateBundleQuote(
  items,
  maxBudget,
  catalog = STORE_PRODUCTS,
) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new RangeError("items must be a non-empty array of product requests.");
  }

  if (maxBudget !== undefined && maxBudget !== null) {
    assertOptionalFiniteNumber(maxBudget, "maxBudget", { allowZero: true });
  }

  const requestedByProductId = new Map();
  const preliminaryLines = items.map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      throw new TypeError(`items[${index}] must be an object.`);
    }

    const rawName = typeof entry.productName === "string" ? entry.productName.trim() : "";
    if (!rawName) {
      throw new RangeError(`items[${index}].productName must be a non-empty string.`);
    }

    const quantity = entry.quantity === undefined ? 1 : entry.quantity;
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new RangeError(`items[${index}].quantity must be a positive integer.`);
    }

    const matches = findProductsByName(rawName, catalog);
    if (matches.length === 0) {
      return {
        requestedName: rawName,
        quantity,
        found: false,
        reason: `Product "${rawName}" was not found in the store catalog.`,
      };
    }

    if (matches.length > 1) {
      return {
        requestedName: rawName,
        quantity,
        found: false,
        ambiguous: true,
        candidates: matches.map((item) => item.name),
        reason: `Product name "${rawName}" matched multiple items: ${matches.map((item) => item.name).join(", ")}.`,
      };
    }

    const [product] = matches;
    requestedByProductId.set(
      product.id,
      (requestedByProductId.get(product.id) ?? 0) + quantity,
    );

    return {
      requestedName: rawName,
      quantity,
      found: true,
      product,
    };
  });

  const lineItems = preliminaryLines.map((line) => {
    if (!line.found) {
      return line;
    }

    const { product, quantity } = line;
    const totalRequested = requestedByProductId.get(product.id) ?? quantity;
    const lineTotal = product.price * quantity;
    const sufficientStock = totalRequested <= product.stock;

    return {
      requestedName: line.requestedName,
      productName: product.name,
      category: product.category,
      found: true,
      quantity,
      totalRequestedForProduct: totalRequested,
      unitPrice: product.price,
      lineTotal,
      currency: STORE_CURRENCY,
      availableStock: product.stock,
      inStock: product.inStock,
      sufficientStock,
      shortfall: sufficientStock ? 0 : totalRequested - product.stock,
    };
  });

  const allProductsFound = lineItems.every((line) => line.found);
  const allItemsInStock =
    allProductsFound && lineItems.every((line) => line.sufficientStock);
  const totalCost = allProductsFound
    ? lineItems.reduce((sum, line) => sum + line.lineTotal, 0)
    : null;

  const hasBudget = maxBudget !== undefined && maxBudget !== null;
  let withinBudget = null;
  let remainingBudget = null;
  let overBudgetBy = null;

  if (hasBudget && totalCost !== null) {
    withinBudget = totalCost <= maxBudget;
    remainingBudget = withinBudget ? maxBudget - totalCost : 0;
    overBudgetBy = withinBudget ? 0 : totalCost - maxBudget;
  }

  return {
    currency: STORE_CURRENCY,
    items: lineItems,
    allProductsFound,
    allItemsInStock,
    canFulfillBundle: allProductsFound && allItemsInStock,
    totalCost,
    maxBudget: hasBudget ? maxBudget : null,
    withinBudget,
    remainingBudget,
    overBudgetBy,
  };
}
