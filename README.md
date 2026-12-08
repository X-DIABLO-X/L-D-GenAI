# L&D AI Engineering — GenAI Assignments

Backend implementations for the Week 1 Generative AI & Agent Engineering assignments using Node.js, Express, `@google/genai`, LangChain (`langchain`, `@langchain/core`, `@langchain/google`), Tavily Search (`@langchain/tavily`), and Zod.

## Week 1 Assignment Index

| # | Assignment | Core Stack | Endpoint | Port | Directory |
| --- | --- | --- | --- | ---: | --- |
| 01 | AI Customer Support Assistant | Gemini SDK + Express | `POST /support/reply` | 8081 | [`week-1/01-customer-support/`](week-1/01-customer-support/README.md) |
| 02 | AI Interview Feedback System | LangChain `ChatGoogle` (`llm.invoke`) + Bonus reference answer | `POST /interview/evaluate` | 8082 | [`week-1/02-interview-evaluator/`](week-1/02-interview-evaluator/README.md) |
| 03 | AI Career Research Assistant | LangChain `createAgent` + Tavily Search + Bonus `weeksAvailable` | `POST /career/analyze` | 8083 | [`week-1/03-career-research/`](week-1/03-career-research/README.md) |
| 04 | AI University Helpdesk Agent | LangChain `createAgent` + custom Zod lookup tool | `POST /helpdesk/chat` | 8084 | [`week-1/04-university-helpdesk/`](week-1/04-university-helpdesk/README.md) |
| 05 | AI Smart Expense Assistant | Multi-tool agent (4 deterministic tools + auth-guarded bonus `add_expense`) | `POST /expenses/chat` | 8085 | [`week-1/05-expense-assistant/`](week-1/05-expense-assistant/README.md) |
| 06 | AI Shopping Advisor & Market Comparison Agent | Internal store tools + Tavily Search + Bonus bundle calculator | `POST /shopping/chat` | 8086 | [`week-1/06-shopping-advisor/`](week-1/06-shopping-advisor/README.md) |

## Quick Start

Install dependencies and run the full automated test suite across all six assignments from the repository root:

```bash
npm run install:all
npm test
```

To run any individual assignment server:

```bash
cd week-1/01-customer-support
cp .env.example .env
# Add your real GEMINI_API_KEY (and TAVILY_API_KEY for assignments 03 and 06)
npm install
npm start
```

## Engineering Conventions

- **Input validation before inference**: All endpoints validate request JSON and fields upfront, returning `HTTP 400` before calling an external model or search service.
- **Clean response contracts**: Successful requests return `HTTP 200` with `{ "response": "..." }`; upstream failures or empty outputs return `HTTP 502` with a generic error payload.
- **Reusable clients**: SDK, `ChatGoogle`, `TavilySearch`, and `createAgent` instances are constructed once at startup outside HTTP handlers.
- **Prompt injection & untrusted data defense**: User inputs and web search snippets are separated from system instructions and treated strictly as data.
- **Deterministic JS logic**: Policy lookups, expense totals, budget calculations, product filtering, and bundle totals run in pure JavaScript rather than relying on LLM arithmetic.
- **Zero committed secrets**: Real API keys remain exclusively in local `.env` files (git-ignored).
