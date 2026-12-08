import "dotenv/config";
import { createCareerRuntime } from "./ai/careerAgent.js";
import { createServer } from "./http/createServer.js";

const parsedPort = Number.parseInt(process.env.PORT ?? "", 10);
const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 8083;

// Initialize Gemini, Tavily Search, and the LangChain agent once outside request handlers.
const runtime = createCareerRuntime();
const app = createServer({ agent: runtime.agent });

app.listen(port, () => {
  console.log(`AI Career Research Assistant listening on port ${port} (model: ${runtime.model})`);
});
