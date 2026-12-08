# Assignment 06 — AI Shopping Advisor and Market Comparison Agent

A Node.js and Express backend agent combining deterministic internal store catalog tools (built with LangChain `tool()` and Zod v4) and external web research (`TavilySearch`) powered by Gemini (`@langchain/google` + `langchain` `createAgent`).

## Features & Architecture

- **`src/data/storeCatalog.js`**: Immutable fictional store catalog (6 products, prices in `INR`).
- **`src/domain/catalogEngine.js`**: Pure deterministic JavaScript functions (`parseRamInGb`, `findProductsByName`, `filterStoreProducts`, `inspectProductStock`, and bonus `calculateBundleQuote`).
- **`src/tools/shoppingTools.js`**: Four Zod-validated LangChain tools (`search_product`, `filter_products`, `check_stock`, and bonus `calculate_bundle_total`) with structured console logging.
- **`src/ai/shoppingAgent.js`**: Initializes `ChatGoogle`, `TavilySearch`, and `createAgent` once at startup outside HTTP request handlers, logs tool execution traces, and extracts only the final AI message text.
- **`src/http/createServer.js`**: Express 5 HTTP server with malformed JSON handling, request validation (`400`), `GET /health`, `POST /shopping/chat`, and upstream error mapping (`502`).
- **`src/index.js`**: Loads environment variables via `dotenv/config` and starts the server on `PORT` (default `8086`).

## Setup

### 1. Install Dependencies

```bash
cd week-1/06-shopping-advisor
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your credentials:

```bash
cp .env.example .env
```

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `8086` | HTTP port for the Express server |
| `GEMINI_API_KEY` | Yes | — | Google Gemini API key |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model identifier |
| `TAVILY_API_KEY` | Yes | — | Tavily Search API key |

> Never commit `.env` or real API keys. `.gitignore` excludes `.env`, `.env.*` (except `.env.example`), `node_modules/`, `.DS_Store`, and `*.log`.

## Run Commands

```bash
npm start       # Start production server (node src/index.js)
npm run dev     # Start server in watch mode (node --watch src/index.js)
npm test        # Run automated tests (node --test tests/*.test.js)
```

## Fictional Store Catalog (`INR`)

| ID | Name | Category | Price (INR) | Stock | RAM |
| ---: | --- | --- | ---: | ---: | --- |
| 1 | Lenovo IdeaPad | `laptop` | 45,000 | 8 | `8GB` |
| 2 | ASUS Vivobook | `laptop` | 55,000 | 5 | `16GB` |
| 3 | MacBook Air | `laptop` | 90,000 | 3 | `16GB` |
| 4 | Dell Inspiron | `laptop` | 60,000 | 0 | `16GB` |
| 5 | Logitech Mouse | `accessories` | 1,500 | 20 | — |
| 6 | Mechanical Keyboard | `accessories` | 3,500 | 12 | — |

## Tool Contracts

| Tool | Type | Input Schema | Responsibility |
| --- | --- | --- | --- |
| `search_product` | Custom (Zod) | `{ productName: string }` | Case-insensitive exact-preferred lookup with substring fallback |
| `filter_products` | Custom (Zod) | `{ category: string, maxPrice?: number, minRamGB?: number }` | Deterministic category normalization, inclusive `maxPrice`, numeric `minRamGB`, and stock disclosure |
| `check_stock` | Custom (Zod) | `{ productName: string }` | Returns `{ found, productName, stock, inStock, availabilityMessage }` |
| `calculate_bundle_total` *(Bonus)* | Custom (Zod) | `{ items: [{ productName: string, quantity?: number }], maxBudget?: number }` | Computes combined INR cost in JS, checks cumulative stock sufficiency, and checks budget |
| `tavily_search` (`TavilySearch`) | External | `maxResults: 5`, `topic: "general"` | Researches external online prices/specs only when requested; cites retrieved URLs |

## API Contract

### `GET /health`

Response (`200 OK`):

```json
{
  "status": "ok"
}
```

### `POST /shopping/chat`

Request body:

```json
{
  "prompt": "I am a software engineering student looking for a laptop within 60000 with at least 16GB RAM. What should I buy from your store?"
}
```

Responses:
- **`200 OK`**: `{ "response": "..." }` — Final AI text only (no raw tool outputs or internal traces).
- **`400 Bad Request`**: `{ "error": "..." }` — Missing/non-string/whitespace `prompt`, non-object JSON body, or malformed JSON (validated before invoking the agent).
- **`502 Bad Gateway`**: `{ "error": "..." }` — Upstream AI/search failure or empty final AI response.

## Acceptance Test Scenarios (`curl`)

### 1. Specific Product Price Lookup (`search_product`, no Tavily)

```bash
curl -X POST http://localhost:8086/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"What is the price of MacBook Air?"}'
```
Expected: Internal lookup reports **INR 90,000** (and 3 units in stock).

### 2. Budget Laptop Filter (`filter_products`, inclusive `maxPrice = 60000`)

```bash
curl -X POST http://localhost:8086/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Show me laptops under or equal to INR 60,000."}'
```
Expected: Returns **Lenovo IdeaPad** (INR 45,000, in stock), **ASUS Vivobook** (INR 55,000, in stock), and **Dell Inspiron** (INR 60,000, explicitly disclosed as **out of stock**).

### 3. Stock Availability Check (`check_stock`)

```bash
curl -X POST http://localhost:8086/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Is Dell Inspiron available?"}'
```
Expected: Confirms **Dell Inspiron is out of stock** (0 units available).

### 4. Multi-Constraint Recommendation (`filter_products` with `minRamGB = 16` & `maxPrice = 60000`)

```bash
curl -X POST http://localhost:8086/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"I am a software engineering student looking for a laptop within 60000 with at least 16GB RAM. What should I buy from your store?"}'
```
Expected: Recommends **ASUS Vivobook** (INR 55,000, 16GB RAM, 5 in stock) and discloses that **Dell Inspiron** meets budget/RAM specs but is **out of stock**.

### 5. Store vs. Online Market Comparison (`search_product` + `TavilySearch`)

```bash
curl -X POST http://localhost:8086/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Compare your ASUS Vivobook price with current online prices in India."}'
```
Expected: Combines internal store lookup (`INR 55,000`) with Tavily external findings, separates store facts from external prices, cites actual retrieved URLs, and discloses configuration/model uncertainty (missing CPU generation, SKU, storage, display variant).

### 6. Multi-Item Bundle Within Budget (`filter_products` + bonus `calculate_bundle_total`)

```bash
curl -X POST http://localhost:8086/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Can I buy a laptop and accessories from your store within INR 60,000? Suggest a combination with the exact total."}'
```
Expected: Multiple lookups + deterministic JS bundle calculation (e.g., **ASUS Vivobook + Logitech Mouse + Mechanical Keyboard = INR 60,000**, or **Lenovo IdeaPad + Logitech Mouse + Mechanical Keyboard = INR 50,000**).

### 7. Direct General Knowledge Answer (No Unnecessary Tool Calls)

```bash
curl -X POST http://localhost:8086/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"What is an operating system?"}'
```
Expected: Answered directly by Gemini; terminal trace prints `Tool execution trace: none (direct model answer)`.

### 8. Input Validation Guard (`400 Bad Request`)

```bash
curl -X POST http://localhost:8086/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"   "}'
```
Expected: HTTP `400` with `{ "error": "A non-empty string 'prompt' field is required." }` before invoking the model.
