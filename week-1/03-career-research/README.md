# Assignment 03 — AI Career Research Assistant

Backend REST API built with Express 5, LangChain (`createAgent`), Google Gemini (`ChatGoogle`), and Tavily Search (`TavilySearch`). It researches live job market requirements for a candidate's target role and location, compares them against existing skills, and generates an actionable, source-grounded learning roadmap.

## Features

- **Search-First Agent Architecture**: Uses LangChain `createAgent()` with `TavilySearch` (`maxResults: 5`, `topic: "general"`, `searchDepth: "basic"`) and `ChatGoogle` (`temperature: 0.2`, `maxOutputTokens: 2500`) initialized once at startup.
- **Strict Input Validation**: Validates `targetRole`, `experienceLevel`, `location`, `currentSkills` (allowing `[]` for beginners, rejecting non-arrays or blank entries), and optional bonus `weeksAvailable` (`1`–`52`, defaulting to `4`) before invoking the agent.
- **Prompt Injection & Hallucination Guardrails**: Frames user profile fields and web snippets strictly as untrusted data, prohibits fabricated vacancies/statistics/URLs, and requires clear disclosure if search fails or yields insufficient evidence.
- **Clean Response Extraction & Terminal Tool Logs**: Logs tool execution summaries via `console.info` on the server while returning only `{ "response": "..." }` to the client (never exposing intermediate tool calls, raw snippets, or the `messages` array).

## Project Structure

```text
week-1/03-career-research/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── src/
│   ├── ai/
│   │   └── careerAgent.js
│   ├── domain/
│   │   └── careerProfile.js
│   ├── http/
│   │   └── createServer.js
│   └── index.js
└── tests/
    └── careerResearch.test.js
```

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create a local `.env` file from `.env.example` and add your API keys:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `8083` | HTTP port for the Express server |
| `GEMINI_API_KEY` | Yes | — | Google Gemini API key (never commit real keys) |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model identifier passed to `ChatGoogle` |
| `TAVILY_API_KEY` | Yes | — | Tavily Search API key used by `TavilySearch` |

## Run Commands

```bash
# Start server
npm start

# Start server in watch mode for development
npm run dev

# Run automated unit and HTTP tests (mocked agent)
npm test
```

## API Contract

### `GET /health`

Returns `200 OK`:

```json
{
  "status": "ok",
  "service": "03-career-research"
}
```

### `POST /career/analyze`

Request body (`application/json`):

```json
{
  "targetRole": "Backend Developer",
  "currentSkills": ["JavaScript", "Node.js", "Express", "MongoDB"],
  "experienceLevel": "Fresher",
  "location": "India",
  "weeksAvailable": 4
}
```

#### Field Rules

- `targetRole` (`string`, required): Non-empty target job title.
- `currentSkills` (`string[]`, required): Array of non-empty strings. An empty array `[]` is allowed for beginner profiles.
- `experienceLevel` (`string`, required): Non-empty experience level (e.g., `"Fresher"`, `"Junior"`, `"Mid-level"`).
- `location` (`string`, required): Non-empty target job market location (e.g., `"India"`, `"Germany"`, `"United States"`).
- `weeksAvailable` (`number`, optional bonus): Finite integer between `1` and `52`. Defaults to `4` when omitted. Non-integers, strings, `null`, `NaN`, or values outside `1..52` return HTTP `400`.

#### Responses

- **`200 OK`**: `{ "response": "..." }` containing the final AI text with all 6 sections:
  1. Current market requirements from search
  2. Existing strengths
  3. Skill gaps and priorities
  4. Learning roadmap (`N`-week plan matching `weeksAvailable`)
  5. Project recommendations
  6. Relevant retrieved source URLs (or explicit disclosure if search failed / evidence was insufficient)
- **`400 Bad Request`**: `{ "error": "..." }` for malformed JSON or invalid profile fields (returned before calling the AI agent).
- **`502 Bad Gateway`**: `{ "error": "..." }` if the upstream AI call fails or returns an empty final answer.

## Curl Test Scenarios

Verify the service is running:

```bash
curl -s http://localhost:8083/health
```

### 1. Frontend Role with React Skills (Frontend-Specific Roadmap)

```bash
curl -X POST http://localhost:8083/career/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "targetRole": "Frontend Developer",
    "currentSkills": ["HTML", "CSS", "JavaScript", "React"],
    "experienceLevel": "Fresher",
    "location": "India"
  }'
```

### 2. Backend Role with Node.js Skills (Backend-Specific Roadmap)

```bash
curl -X POST http://localhost:8083/career/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "targetRole": "Backend Developer",
    "currentSkills": ["JavaScript", "Node.js", "Express", "MongoDB"],
    "experienceLevel": "Fresher",
    "location": "India"
  }'
```

### 3. AI Engineer with Empty Skills Array (Beginner-Friendly Plan)

```bash
curl -X POST http://localhost:8083/career/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "targetRole": "AI Engineer",
    "currentSkills": [],
    "experienceLevel": "Beginner",
    "location": "India"
  }'
```

### 4. Different Target Location (Location-Relevant Research)

```bash
curl -X POST http://localhost:8083/career/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "targetRole": "Cloud DevOps Engineer",
    "currentSkills": ["Linux", "Docker", "Git"],
    "experienceLevel": "Junior",
    "location": "Germany"
  }'
```

### 5. Bonus: Custom `weeksAvailable` Timeline (8-Week Plan)

```bash
curl -X POST http://localhost:8083/career/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "targetRole": "Full Stack Developer",
    "currentSkills": ["JavaScript", "React", "PostgreSQL"],
    "experienceLevel": "Junior",
    "location": "United Kingdom",
    "weeksAvailable": 8
  }'
```

### 6. Missing `targetRole` (HTTP 400 Validation Error)

```bash
curl -i -X POST http://localhost:8083/career/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "currentSkills": ["JavaScript", "React"],
    "experienceLevel": "Fresher",
    "location": "India"
  }'
```

### 7. Invalid `weeksAvailable` (HTTP 400 Validation Error)

```bash
curl -i -X POST http://localhost:8083/career/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "targetRole": "Backend Developer",
    "currentSkills": ["Node.js"],
    "experienceLevel": "Fresher",
    "location": "India",
    "weeksAvailable": 60
  }'
```

### Verifying Tool Execution & Search Failure Handling

- During live requests, inspect the server terminal for `[career-agent] Tool execution summary:` logs showing `tavily_search` calls, search query arguments, and result counts.
- To test search failure disclosure without fabricating links, temporarily set an invalid `TAVILY_API_KEY` in `.env` and send a valid request; verify the terminal logs `hasErrors: true` and the response explicitly discloses that live market search failed without inventing URLs.
