import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { STORE_CURRENCY, STORE_PRODUCTS } from "../data/storeCatalog.js";
import {
  calculateBundleQuote,
  filterStoreProducts,
  findProductsByName,
  inspectProductStock,
} from "../domain/catalogEngine.js";

/**
 * Builds the four deterministic internal store tools bound to the supplied catalog.
 */
export function createShoppingTools(catalog = STORE_PRODUCTS) {
  const searchProductTool = tool(
    async (input) => {
      console.log("[Tool] search_product", input);
      const matches = findProductsByName(input.productName, catalog);

      if (matches.length === 0) {
        return JSON.stringify({
          found: false,
          count: 0,
          currency: STORE_CURRENCY,
          products: [],
          message: `No product matching "${input.productName}" was found in the store catalog.`,
        });
      }

      return JSON.stringify({
        found: true,
        count: matches.length,
        currency: STORE_CURRENCY,
        products: matches,
      });
    },
    {
      name: "search_product",
      description:
        "Look up a specific product by exact or partial name in the internal store catalog. Returns price in INR, category, RAM (if applicable), stock count, and inStock status.",
      schema: z.object({
        productName: z
          .string()
          .trim()
          .min(1)
          .describe("Exact or partial product name to look up (for example, 'MacBook Air' or 'ASUS Vivobook')"),
      }),
    },
  );

  const filterProductsTool = tool(
    async (input) => {
      console.log("[Tool] filter_products", input);
      const matches = filterStoreProducts(input, catalog);
      const availableCount = matches.filter((item) => item.inStock).length;
      const outOfStockCount = matches.length - availableCount;

      return JSON.stringify({
        count: matches.length,
        availableCount,
        outOfStockCount,
        currency: STORE_CURRENCY,
        filtersApplied: {
          category: input.category,
          maxPrice: input.maxPrice ?? null,
          minRamGB: input.minRamGB ?? null,
        },
        products: matches,
        ...(matches.length === 0
          ? { message: "No store products matched the specified filters." }
          : {}),
      });
    },
    {
      name: "filter_products",
      description:
        "Filter store products by category ('laptop' or 'accessories'), optional inclusive maxPrice in INR, and optional minRamGB. Returns matching products including stock and inStock status so out-of-stock items can be disclosed.",
      schema: z.object({
        category: z
          .string()
          .trim()
          .min(1)
          .describe("Store category name, such as 'laptop' or 'accessories'"),
        maxPrice: z
          .number()
          .finite()
          .nonnegative()
          .optional()
          .describe("Optional inclusive maximum price in INR"),
        minRamGB: z
          .number()
          .finite()
          .positive()
          .optional()
          .describe("Optional minimum RAM capacity in GB (for example, 16)"),
      }),
    },
  );

  const checkStockTool = tool(
    async (input) => {
      console.log("[Tool] check_stock", input);
      const availability = inspectProductStock(input.productName, catalog);
      return JSON.stringify(availability);
    },
    {
      name: "check_stock",
      description:
        "Check real-time internal store stock count and availability status for a specific product name.",
      schema: z.object({
        productName: z
          .string()
          .trim()
          .min(1)
          .describe("Product name to inspect for store stock availability"),
      }),
    },
  );

  const calculateBundleTotalTool = tool(
    async (input) => {
      console.log("[Tool] calculate_bundle_total", input);
      const quote = calculateBundleQuote(input.items, input.maxBudget, catalog);
      return JSON.stringify(quote);
    },
    {
      name: "calculate_bundle_total",
      description:
        "Calculate the combined INR total of multiple selected store products and quantities, verify stock sufficiency for every item, and optionally check whether the bundle fits within maxBudget (inclusive).",
      schema: z.object({
        items: z
          .array(
            z.object({
              productName: z
                .string()
                .trim()
                .min(1)
                .describe("Store product name to include in the bundle"),
              quantity: z
                .number()
                .int()
                .positive()
                .default(1)
                .describe("Positive integer quantity for this item (defaults to 1)"),
            }),
          )
          .min(1)
          .describe("Non-empty list of store products and quantities to total"),
        maxBudget: z
          .number()
          .finite()
          .nonnegative()
          .optional()
          .describe("Optional inclusive maximum bundle budget in INR"),
      }),
    },
  );

  const customTools = [
    searchProductTool,
    filterProductsTool,
    checkStockTool,
    calculateBundleTotalTool,
  ];

  return {
    searchProductTool,
    filterProductsTool,
    checkStockTool,
    calculateBundleTotalTool,
    customTools,
  };
}

export const {
  searchProductTool,
  filterProductsTool,
  checkStockTool,
  calculateBundleTotalTool,
  customTools,
} = createShoppingTools();
