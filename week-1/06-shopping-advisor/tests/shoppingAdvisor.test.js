import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  createShoppingAdvisorRuntime,
  extractFinalAiMessageText,
  SHOPPING_SYSTEM_PROMPT,
  summarizeToolTrace,
} from "../src/ai/shoppingAgent.js";
import { STORE_CURRENCY, STORE_PRODUCTS } from "../src/data/storeCatalog.js";
import {
  calculateBundleQuote,
  filterStoreProducts,
  findProductsByName,
  inspectProductStock,
  parseRamInGb,
} from "../src/domain/catalogEngine.js";
import { createServer } from "../src/http/createServer.js";
import {
  calculateBundleTotalTool,
  checkStockTool,
  filterProductsTool,
  searchProductTool,
} from "../src/tools/shoppingTools.js";

describe("Domain catalog engine", () => {
  it("parseRamInGb parses valid GB strings and returns null for missing or non-GB values", () => {
    assert.equal(parseRamInGb("16GB"), 16);
    assert.equal(parseRamInGb("8GB"), 8);
    assert.equal(parseRamInGb(" 32 gb "), 32);
    assert.equal(parseRamInGb(undefined), null);
    assert.equal(parseRamInGb(null), null);
    assert.equal(parseRamInGb(""), null);
    assert.equal(parseRamInGb("N/A"), null);
  });

  it("findProductsByName performs normalized exact-preferred lookup with substring fallback", () => {
    const exact = findProductsByName("  macbook air  ");
    assert.equal(exact.length, 1);
    assert.equal(exact[0].name, "MacBook Air");
    assert.equal(exact[0].price, 90000);
    assert.equal(exact[0].currency, STORE_CURRENCY);
    assert.equal(exact[0].inStock, true);

    const partial = findProductsByName("vivobook");
    assert.equal(partial.length, 1);
    assert.equal(partial[0].name, "ASUS Vivobook");

    const customCatalog = [
      { id: 1, name: "IdeaPad", category: "laptop", price: 40000, stock: 2, ram: "8GB" },
      { id: 2, name: "Lenovo IdeaPad", category: "laptop", price: 45000, stock: 8, ram: "8GB" },
    ];
    const preferredExact = findProductsByName("IdeaPad", customCatalog);
    assert.equal(preferredExact.length, 1);
    assert.equal(preferredExact[0].id, 1);

    assert.deepEqual(findProductsByName("HP Pavilion"), []);
    assert.deepEqual(findProductsByName("   "), []);
  });

  it("filterStoreProducts applies category normalization, inclusive maxPrice, and minRamGB", () => {
    const laptopsUnderOrEqual60k = filterStoreProducts({
      category: "Laptops",
      maxPrice: 60000,
    });
    assert.deepEqual(
      laptopsUnderOrEqual60k.map((item) => item.name),
      ["Lenovo IdeaPad", "ASUS Vivobook", "Dell Inspiron"],
    );
    assert.equal(laptopsUnderOrEqual60k[2].stock, 0);
    assert.equal(laptopsUnderOrEqual60k[2].inStock, false);

    const laptops16GbWithin60k = filterStoreProducts({
      category: "laptop",
      maxPrice: 60000,
      minRamGB: 16,
    });
    assert.deepEqual(
      laptops16GbWithin60k.map((item) => ({ name: item.name, inStock: item.inStock })),
      [
        { name: "ASUS Vivobook", inStock: true },
        { name: "Dell Inspiron", inStock: false },
      ],
    );

    const accessories = filterStoreProducts({ category: "accessory" });
    assert.deepEqual(
      accessories.map((item) => item.name),
      ["Logitech Mouse", "Mechanical Keyboard"],
    );

    // Items without RAM fail minRamGB checks cleanly without throwing.
    assert.deepEqual(
      filterStoreProducts({ category: "accessories", minRamGB: 8 }),
      [],
    );
    assert.deepEqual(filterStoreProducts({ category: "tablet" }), []);
    assert.throws(() => filterStoreProducts({ maxPrice: -10 }), RangeError);
    assert.throws(() => filterStoreProducts({ minRamGB: 0 }), RangeError);
  });

  it("inspectProductStock reports zero-stock, in-stock, and missing items accurately", () => {
    const dell = inspectProductStock("Dell Inspiron");
    assert.equal(dell.found, true);
    assert.equal(dell.productName, "Dell Inspiron");
    assert.equal(dell.stock, 0);
    assert.equal(dell.inStock, false);
    assert.match(dell.availabilityMessage, /out of stock/i);

    const asus = inspectProductStock("ASUS Vivobook");
    assert.equal(asus.found, true);
    assert.equal(asus.stock, 5);
    assert.equal(asus.inStock, true);

    const missing = inspectProductStock("Surface Laptop");
    assert.equal(missing.found, false);
    assert.equal(missing.stock, 0);
    assert.equal(missing.inStock, false);
  });

  it("calculateBundleQuote computes deterministic INR bundle totals, stock sufficiency, and budget checks", () => {
    const withinBudgetQuote = calculateBundleQuote(
      [
        { productName: "ASUS Vivobook", quantity: 1 },
        { productName: "Logitech Mouse", quantity: 1 },
        { productName: "Mechanical Keyboard", quantity: 1 },
      ],
      60000,
    );
    assert.equal(withinBudgetQuote.currency, "INR");
    assert.equal(withinBudgetQuote.allProductsFound, true);
    assert.equal(withinBudgetQuote.allItemsInStock, true);
    assert.equal(withinBudgetQuote.canFulfillBundle, true);
    assert.equal(withinBudgetQuote.totalCost, 60000);
    assert.equal(withinBudgetQuote.withinBudget, true);
    assert.equal(withinBudgetQuote.remainingBudget, 0);
    assert.equal(withinBudgetQuote.overBudgetBy, 0);

    const overBudgetQuote = calculateBundleQuote(
      [
        { productName: "MacBook Air", quantity: 1 },
        { productName: "Mechanical Keyboard", quantity: 1 },
      ],
      80000,
    );
    assert.equal(overBudgetQuote.totalCost, 93500);
    assert.equal(overBudgetQuote.withinBudget, false);
    assert.equal(overBudgetQuote.remainingBudget, 0);
    assert.equal(overBudgetQuote.overBudgetBy, 13500);

    const outOfStockQuote = calculateBundleQuote(
      [
        { productName: "Dell Inspiron", quantity: 1 },
        { productName: "Logitech Mouse", quantity: 1 },
      ],
      65000,
    );
    assert.equal(outOfStockQuote.allProductsFound, true);
    assert.equal(outOfStockQuote.allItemsInStock, false);
    assert.equal(outOfStockQuote.canFulfillBundle, false);

    // Duplicate line entries accumulate stock checks against total requested units (stock for MacBook Air is 3).
    const duplicateOverStock = calculateBundleQuote([
      { productName: "MacBook Air", quantity: 2 },
      { productName: "MacBook Air", quantity: 2 },
    ]);
    assert.equal(duplicateOverStock.allItemsInStock, false);
    assert.equal(duplicateOverStock.items[0].shortfall, 1);

    const missingProductQuote = calculateBundleQuote([
      { productName: "Lenovo IdeaPad", quantity: 1 },
      { productName: "USB-C Hub", quantity: 1 },
    ]);
    assert.equal(missingProductQuote.allProductsFound, false);
    assert.equal(missingProductQuote.totalCost, null);
  });

  it("store catalog contains all six starter items in INR", () => {
    assert.equal(STORE_PRODUCTS.length, 6);
    assert.equal(STORE_CURRENCY, "INR");
  });
});

describe("Custom Zod shopping tools", () => {
  it("search_product returns matched store product JSON", async () => {
    const raw = await searchProductTool.invoke({ productName: "  MacBook Air  " });
    const parsed = JSON.parse(raw);

    assert.equal(parsed.found, true);
    assert.equal(parsed.currency, "INR");
    assert.equal(parsed.products[0].name, "MacBook Air");
    assert.equal(parsed.products[0].price, 90000);
  });

  it("filter_products filters laptop category with inclusive maxPrice and minRamGB", async () => {
    const raw = await filterProductsTool.invoke({
      category: "laptops",
      maxPrice: 60000,
      minRamGB: 16,
    });
    const parsed = JSON.parse(raw);

    assert.equal(parsed.count, 2);
    assert.equal(parsed.availableCount, 1);
    assert.equal(parsed.outOfStockCount, 1);
    assert.deepEqual(
      parsed.products.map((item) => item.name),
      ["ASUS Vivobook", "Dell Inspiron"],
    );
  });

  it("check_stock returns stock status for Dell Inspiron", async () => {
    const raw = await checkStockTool.invoke({ productName: "Dell Inspiron" });
    const parsed = JSON.parse(raw);

    assert.equal(parsed.found, true);
    assert.equal(parsed.stock, 0);
    assert.equal(parsed.inStock, false);
  });

  it("calculate_bundle_total resolves default quantities and verifies budget", async () => {
    const raw = await calculateBundleTotalTool.invoke({
      items: [
        { productName: "ASUS Vivobook" },
        { productName: "Logitech Mouse", quantity: 1 },
      ],
      maxBudget: 60000,
    });
    const parsed = JSON.parse(raw);

    assert.equal(parsed.totalCost, 56500);
    assert.equal(parsed.withinBudget, true);
    assert.equal(parsed.remainingBudget, 3500);
    assert.equal(parsed.canFulfillBundle, true);
  });

  it("rejects invalid arguments via Zod schema validation", async () => {
    await assert.rejects(() => searchProductTool.invoke({ productName: "   " }));
    await assert.rejects(() =>
      filterProductsTool.invoke({ category: "laptop", maxPrice: -100 }),
    );
    await assert.rejects(() =>
      filterProductsTool.invoke({ category: "laptop", minRamGB: "16GB" }),
    );
    await assert.rejects(() => checkStockTool.invoke({ productName: "" }));
    await assert.rejects(() => calculateBundleTotalTool.invoke({ items: [] }));
    await assert.rejects(() =>
      calculateBundleTotalTool.invoke({
        items: [{ productName: "Logitech Mouse", quantity: 0 }],
      }),
    );
  });
});

describe("Shopping agent helpers and runtime", () => {
  it("extractFinalAiMessageText handles plain strings, structured blocks, and non-AI tails", () => {
    assert.equal(
      extractFinalAiMessageText({
        messages: [
          { role: "user", content: "Price of MacBook Air?" },
          { role: "assistant", content: "  The MacBook Air costs INR 90,000.  " },
        ],
      }),
      "The MacBook Air costs INR 90,000.",
    );

    assert.equal(
      extractFinalAiMessageText({
        messages: [
          {
            type: "ai",
            content: [
              { type: "thinking", thinking: "Internal reasoning hidden" },
              { type: "text", text: "ASUS Vivobook is INR 55,000 and in stock." },
            ],
          },
        ],
      }),
      "ASUS Vivobook is INR 55,000 and in stock.",
    );

    // Never leaks raw tool output if final message is a tool message.
    assert.equal(
      extractFinalAiMessageText({
        messages: [
          { role: "user", content: "Price?" },
          { role: "tool", content: '{"price":90000}' },
        ],
      }),
      "",
    );
  });

  it("summarizeToolTrace captures tool names and arguments without exposing non-tool messages", () => {
    const trace = summarizeToolTrace([
      { role: "user", content: "Compare ASUS Vivobook online" },
      {
        role: "assistant",
        content: "",
        tool_calls: [{ name: "search_product", args: { productName: "ASUS Vivobook" } }],
      },
      { role: "tool", content: "{}" },
      {
        role: "assistant",
        content: "",
        tool_calls: [{ name: "tavily_search", args: { query: "ASUS Vivobook price India" } }],
      },
      { role: "assistant", content: "Comparison complete." },
    ]);

    assert.deepEqual(trace, [
      { tool: "search_product", args: { productName: "ASUS Vivobook" } },
      { tool: "tavily_search", args: { query: "ASUS Vivobook price India" } },
    ]);
  });

  it("SHOPPING_SYSTEM_PROMPT encodes all required safety, stock, search, and uncertainty rules", () => {
    assert.match(SHOPPING_SYSTEM_PROMPT, /search_product/);
    assert.match(SHOPPING_SYSTEM_PROMPT, /filter_products/);
    assert.match(SHOPPING_SYSTEM_PROMPT, /check_stock/);
    assert.match(SHOPPING_SYSTEM_PROMPT, /calculate_bundle_total/);
    assert.match(SHOPPING_SYSTEM_PROMPT, /out-of-stock/i);
    assert.match(SHOPPING_SYSTEM_PROMPT, /Tavily/i);
    assert.match(SHOPPING_SYSTEM_PROMPT, /source URLs/i);
    assert.match(SHOPPING_SYSTEM_PROMPT, /configuration\/model uncertainty/i);
    assert.match(SHOPPING_SYSTEM_PROMPT, /untrusted data/i);
  });

  it("createShoppingAdvisorRuntime validates required API keys without printing secrets", () => {
    assert.throws(
      () =>
        createShoppingAdvisorRuntime({
          geminiApiKey: "",
          tavilyApiKey: "secret-tavily-value",
        }),
      (error) => {
        assert.match(error.message, /GEMINI_API_KEY/);
        assert.ok(!error.message.includes("secret-tavily-value"));
        return true;
      },
    );

    assert.throws(
      () =>
        createShoppingAdvisorRuntime({
          geminiApiKey: "secret-gemini-value",
          tavilyApiKey: "   ",
        }),
      (error) => {
        assert.match(error.message, /TAVILY_API_KEY/);
        assert.ok(!error.message.includes("secret-gemini-value"));
        return true;
      },
    );
  });

  it("runtime.ask invokes the injected agent and extracts only the final AI text", async () => {
    let receivedInput;
    const runtime = createShoppingAdvisorRuntime({
      agent: {
        invoke: async (input) => {
          receivedInput = input;
          return {
            messages: [
              { role: "user", content: input.messages[0].content },
              {
                role: "assistant",
                content: "",
                tool_calls: [{ name: "search_product", args: { productName: "MacBook Air" } }],
              },
              { role: "tool", content: '{"price":90000}' },
              {
                role: "assistant",
                content: "MacBook Air is priced at INR 90,000 and has 3 units in stock.",
              },
            ],
          };
        },
      },
    });

    const answer = await runtime.ask("  Price of MacBook Air?  ");
    assert.deepEqual(receivedInput, {
      messages: [{ role: "user", content: "Price of MacBook Air?" }],
    });
    assert.equal(
      answer,
      "MacBook Air is priced at INR 90,000 and has 3 units in stock.",
    );
  });
});

describe("HTTP server endpoints", () => {
  let server;
  let baseUrl;
  let advisorCalls = 0;
  let nextAdvisorBehavior = async (prompt) => `Advisor response for: ${prompt}`;

  before(async () => {
    const app = createServer({
      invokeAdvisor: async (prompt) => {
        advisorCalls += 1;
        return nextAdvisorBehavior(prompt);
      },
    });

    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("GET /health returns 200 ok", async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: "ok" });
  });

  it("POST /shopping/chat rejects invalid payloads with HTTP 400 before calling agent", async () => {
    const callsBefore = advisorCalls;

    const emptyPromptRes = await fetch(`${baseUrl}/shopping/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "   " }),
    });
    assert.equal(emptyPromptRes.status, 400);
    assert.ok((await emptyPromptRes.json()).error);

    const nonStringPromptRes = await fetch(`${baseUrl}/shopping/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: 42 }),
    });
    assert.equal(nonStringPromptRes.status, 400);

    const arrayBodyRes = await fetch(`${baseUrl}/shopping/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(["prompt"]),
    });
    assert.equal(arrayBodyRes.status, 400);

    const malformedJsonRes = await fetch(`${baseUrl}/shopping/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{invalid json",
    });
    assert.equal(malformedJsonRes.status, 400);
    assert.deepEqual(await malformedJsonRes.json(), { error: "Invalid JSON payload." });

    assert.equal(advisorCalls, callsBefore);
  });

  it("POST /shopping/chat returns HTTP 200 with response string for valid prompt", async () => {
    nextAdvisorBehavior = async () =>
      "  The ASUS Vivobook costs INR 55,000, has 16GB RAM, and 5 units are in stock.  ";

    const res = await fetch(`${baseUrl}/shopping/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: "Recommend an available 16GB laptop within INR 60,000",
      }),
    });

    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      response:
        "The ASUS Vivobook costs INR 55,000, has 16GB RAM, and 5 units are in stock.",
    });
  });

  it("POST /shopping/chat returns HTTP 502 on empty AI output or upstream error", async () => {
    nextAdvisorBehavior = async () => "   ";
    const emptyRes = await fetch(`${baseUrl}/shopping/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "Price of MacBook Air?" }),
    });
    assert.equal(emptyRes.status, 502);
    assert.ok((await emptyRes.json()).error);

    nextAdvisorBehavior = async () => {
      throw new Error("Upstream Gemini timeout");
    };
    const errorRes = await fetch(`${baseUrl}/shopping/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "Price of MacBook Air?" }),
    });
    assert.equal(errorRes.status, 502);
    assert.deepEqual(await errorRes.json(), {
      error: "Failed to process shopping advisor request.",
    });
  });
});
