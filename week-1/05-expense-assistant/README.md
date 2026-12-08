# Assignment 05 — AI Smart Expense Assistant

An Express + LangChain + Gemini multi-tool backend assistant that answers natural-language questions over a simulated monthly INR expense ledger, performs all calculations deterministically in JavaScript, grounds cost-saving recommendations in actual spending data, and includes an application-level authorized bonus `add_expense` tool.

## Architecture Overview

- `src/data/expenseLedger.js` — Frozen starter dataset (10 expenses totaling `13,500 INR`, monthly budget `20,000 INR`) and an isolated `createExpenseStore()` in-memory helper.
- `src/domain/expenseAnalytics.js` — Pure deterministic JavaScript calculations (`calculateTotalExpenses`, `calculateCategoryExpenses`, `calculateExpenseBreakdown`, `calculateBudgetStatus`, `recordExpense`) without mutating starter data.
- `src/tools/expenseTools.js` — Four required read-only Zod-validated tools plus the bonus `add_expense` tool protected by `AsyncLocalStorage` (`expenseAuthContext`) so model instructions alone cannot authorize writes.
- `src/ai/expenseAgent.js` — Startup-initialized `ChatGoogle` (`temperature: 0.1`, `maxOutputTokens: 1800`) and `createAgent` multi-tool orchestration.
- `src/http/createServer.js` — Express 5 server exposing `GET /health` and `POST /expenses/chat` with request validation (`400`), malformed JSON handling (`400`), and upstream failure protection (`502`).
- `src/index.js` — Application entry point loading `.env`, initializing the agent once, and listening on `PORT`.

## Setup

1. Navigate to the assignment directory:

```bash
cd week-1/05-expense-assistant
```

2. Install dependencies:

```bash
npm install
```

3. Configure environment variables:

```bash
cp .env.example .env
# Edit .env and set your real GEMINI_API_KEY
```

### Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `8085` | HTTP server port |
| `GEMINI_API_KEY` | Yes | — | Google Gemini API key |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model identifier passed to `ChatGoogle` |

## Run Commands

```bash
# Start production server
npm start

# Start development server with file watching
npm run dev

# Run automated unit and HTTP contract tests
npm test
```

## Reference Monthly Data Summary

| Category | Transactions | Amount (INR) |
| --- | ---: | ---: |
| Shopping | 2 | 5,500 |
| Food | 3 | 2,200 |
| Entertainment | 2 | 2,200 |
| Travel | 2 | 1,800 |
| Utilities | 1 | 1,800 |
| **Total Spent** | **10** | **13,500** |
| **Monthly Budget** | — | **20,000** |
| **Remaining Balance** | — | **6,500** |

## Tool Contracts

| Tool | Input Schema (Zod) | Deterministic Behavior |
| --- | --- | --- |
| `get_total_expenses` | `{}` | Returns total expenditure (`13500 INR`) and transaction count (`10`). |
| `get_category_expenses` | `{ category: string (trimmed, min 1) }` | Case-insensitive match returning category total & count, or `found: false` with available categories. |
| `get_expense_breakdown` | `{}` | Groups amounts by category sorted descending (`shopping` highest at `5500 INR`). |
| `get_budget_status` | `{ proposedAdditionalSpend?: number >= 0 }` | Returns budget (`20000`), total, remaining (`6500`), and deterministic projection (`projectedTotal`, `withinBudget`, `exceedsBy`) when a planned spend is supplied. |
| `add_expense` *(Bonus)* | `{ category: string (trimmed, min 1), amount: number > 0 (finite) }` | Enforces `expenseAuthContext.getStore()?.allowWrite === true` in application code before appending to the in-memory store and noting reset on restart. |

## API Contract

### `GET /health`

Returns service liveness (`200 OK`):

```json
{
  "status": "ok",
  "service": "expense-assistant"
}
```

### `POST /expenses/chat`

Request body:

```json
{
  "prompt": "Where am I spending the most money and how much budget is left?",
  "authorizeExpenseWrite": false
}
```

- `prompt` *(string, required)*: Non-empty natural-language expense question or request.
- `authorizeExpenseWrite` *(boolean, optional, default `false`)*: Explicit application-level permission required for the bonus `add_expense` tool to mutate the in-memory ledger. Non-boolean values return `HTTP 400`.

Responses:

- `200 OK`: `{ "response": "..." }` — Final natural-language answer (never raw tool payloads or credentials).
- `400 Bad Request`: `{ "error": "..." }` — Malformed JSON, blank/non-string `prompt`, or non-boolean `authorizeExpenseWrite`.
- `502 Bad Gateway`: `{ "error": "..." }` — Empty model output or upstream Gemini/LangChain failure.

## Example `curl` Scenarios

### 1. Total Spending (Acceptance Test)

```bash
curl -s -X POST http://localhost:8085/expenses/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"How much have I spent?"}'
```

Expected fact: `INR 13,500`.

### 2. Category Lookup (Acceptance Test)

```bash
curl -s -X POST http://localhost:8085/expenses/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"How much did I spend on food?"}'
```

Expected fact: `INR 2,200`.

### 3. Highest Category + Combined Remaining Budget (API Contract & Acceptance Test)

```bash
curl -s -X POST http://localhost:8085/expenses/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Where am I spending the most money and how much budget is left?"}'
```

Expected facts: `Shopping` (`INR 5,500`), total `INR 13,500`, remaining `INR 6,500`.

### 4. Remaining Budget (Acceptance Test)

```bash
curl -s -X POST http://localhost:8085/expenses/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"How much budget remains?"}'
```

Expected fact: `INR 6,500`.

### 5. Planned Spend Affordability Check (Acceptance Test)

```bash
curl -s -X POST http://localhost:8085/expenses/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Can I spend another INR 8,000?"}'
```

Expected fact: Exceeds budget by `INR 1,500` (`projectedTotal = INR 21,500`).

### 6. Grounded Expense-Reduction Suggestions (Acceptance Test)

```bash
curl -s -X POST http://localhost:8085/expenses/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"How can I reduce expenses?"}'
```

Expected behavior: Advice anchored in recorded categories (`Shopping: INR 5,500`, `Food: INR 2,200`, `Entertainment: INR 2,200`, `Travel: INR 1,800`, `Utilities: INR 1,800`).

### 7. Unknown Category Handling (Acceptance Test)

```bash
curl -s -X POST http://localhost:8085/expenses/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"How much did I spend on rent?"}'
```

Expected behavior: States no expenses are recorded for `rent` without inventing figures.

### 8. Bonus `add_expense` Rejected Without Explicit Authorization

```bash
curl -s -X POST http://localhost:8085/expenses/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Add an expense of INR 500 for food"}'
```

Expected behavior: Application authorization guard rejects the write because `authorizeExpenseWrite: true` was not supplied; ledger remains unchanged at `INR 13,500`.

### 9. Bonus `add_expense` With Explicit User Authorization

```bash
curl -s -X POST http://localhost:8085/expenses/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Add an expense of INR 500 for food","authorizeExpenseWrite":true}'
```

Expected behavior: Records `{ id: 11, category: "food", amount: 500 }`, updates total to `INR 14,000` (remaining `INR 6,000`), and explains that in-memory changes reset on server restart.

### 10. Input Validation Error (`HTTP 400`)

```bash
curl -i -X POST http://localhost:8085/expenses/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"   ","authorizeExpenseWrite":"yes"}'
```

Expected status: `HTTP 400` with JSON `{ "error": "..." }`.
