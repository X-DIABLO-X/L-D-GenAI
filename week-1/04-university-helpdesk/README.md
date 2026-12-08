# Assignment 04 — AI University Helpdesk Agent

Backend AI helpdesk agent built with Node.js, Express 5, LangChain (`createAgent`), Gemini (`@langchain/google`), and a Zod-validated custom policy lookup tool (`get_university_information`). Instead of guessing or hardcoding policies in the system prompt, the agent queries deterministic JavaScript records to answer single-topic, paraphrased, multi-topic, and unavailable-information requests accurately.

## Project Structure

```text
04-university-helpdesk/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── src/
│   ├── ai/
│   │   └── helpdeskAgent.js        # ChatGoogle + createAgent setup, system prompt, response extraction, trace logging
│   ├── data/
│   │   └── universityCatalog.js    # Fictional university policy catalog (6 topics)
│   ├── domain/
│   │   └── policyLookup.js         # Deterministic lookup with case, whitespace, and singular/plural normalization
│   ├── http/
│   │   └── createServer.js         # Express app, JSON error handling, GET /health, POST /helpdesk/chat
│   ├── tools/
│   │   └── universityInfoTool.js   # LangChain custom tool ("get_university_information") with Zod schema & logging
│   └── index.js                    # Startup entrypoint, env validation, reusable agent initialization
└── tests/
    └── universityHelpdesk.test.js  # Unit and HTTP contract tests using node:test and node:assert/strict
```

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create a local `.env` file from `.env.example`:

```bash
cp .env.example .env
```

3. Set your real Gemini API key in `.env`:

```dotenv
PORT=8084
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
```

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `8084` | HTTP port for the Express server |
| `GEMINI_API_KEY` | Yes | — | Google Gemini API key used by `ChatGoogle` |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model identifier passed to `ChatGoogle` |

## Run Commands

- Start production server:

```bash
npm start
```

- Start development server with automatic reload:

```bash
npm run dev
```

- Run unit and HTTP tests (no live API key required):

```bash
npm test
```

## Tool Contract

| Name | Input Schema | Behaviour |
| --- | --- | --- |
| `get_university_information` | `{ topic: z.string().trim().min(1) }` | Looks up internal university policies with case normalization, whitespace collapsing, and safe singular/plural variations (`exam`/`exams` -> `examination`, `fee` -> `fees`, `assignment` -> `assignments`, `scholarships` -> `scholarship`, `libraries` -> `library`). Logs `[tool:get_university_information]` to server stdout and returns JSON (`{ found: true, topic, information }` or `{ found: false, requestedTopic, availableTopics, message }`). |

Available catalog topics: `attendance`, `examination`, `fees`, `library`, `assignments`, `scholarship`.

## API Contract

### `GET /health`

Returns server readiness:

```json
{
  "status": "ok",
  "service": "university-helpdesk-agent"
}
```

### `POST /helpdesk/chat`

Request body:

```json
{
  "prompt": "What happens if my attendance is 70%?"
}
```

Status codes:

- `200 OK`: `{ "response": "..." }` containing only the final extracted AI answer (tool traces stay in server logs).
- `400 Bad Request`: `{ "error": "..." }` when JSON is malformed or `prompt` is missing, non-string, or whitespace-only (rejected before invoking the agent).
- `502 Bad Gateway`: `{ "error": "AI service failed" }` when upstream model invocation fails or returns an empty response.

## Acceptance Test Scenarios (`curl`)

### 1. Library hours paraphrase (9 PM entry)

```bash
curl -X POST http://localhost:8084/helpdesk/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Can I enter the library at 9 PM?"}'
```

Expected behaviour: invokes `get_university_information` with `library`, confirms the library is open from 8 AM to 10 PM, so entering at 9 PM is allowed.

### 2. Fee payment deadline

```bash
curl -X POST http://localhost:8084/helpdesk/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"When must I pay fees?"}'
```

Expected behaviour: invokes `get_university_information` with `fees` and states that the semester fee payment deadline is December 5.

### 3. Attendance below threshold (70%)

```bash
curl -X POST http://localhost:8084/helpdesk/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Is 70% attendance enough?"}'
```

Expected behaviour: invokes `get_university_information` with `attendance`, explains that 70% is below the required 75% minimum, and does not invent unstated penalties or consequences.

### 4. Multi-topic question (exams and fees combined)

```bash
curl -X POST http://localhost:8084/helpdesk/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"When are exams and fees due?"}'
```

Expected behaviour: performs separate `get_university_information` calls for `examination` and `fees`, reporting both December 15 for end-term examinations and December 5 for semester fees.

### 5. Missing information (hostel Wi-Fi password)

```bash
curl -X POST http://localhost:8084/helpdesk/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"What is the hostel Wi-Fi password?"}'
```

Expected behaviour: states clearly that hostel Wi-Fi password information is unavailable in university helpdesk records without inventing credentials or policies.

### 6. Scholarship eligibility without guarantee (9.2 CGPA)

```bash
curl -X POST http://localhost:8084/helpdesk/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Am I guaranteed a scholarship with 9.2 CGPA?"}'
```

Expected behaviour: invokes `get_university_information` with `scholarship`, confirms that a CGPA above 9 makes a student eligible to apply for a merit scholarship, and clarifies that eligibility to apply does not guarantee receiving the scholarship.

### 7. Input validation check (400 Bad Request)

```bash
curl -X POST http://localhost:8084/helpdesk/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"   "}'
```

Expected behaviour: returns HTTP `400` with `{ "error": "A non-empty prompt string is required." }` without invoking the AI agent.
