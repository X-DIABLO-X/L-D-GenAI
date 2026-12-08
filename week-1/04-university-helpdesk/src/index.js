import "dotenv/config";
import { createHelpdeskAgent, DEFAULT_GEMINI_MODEL } from "./ai/helpdeskAgent.js";
import { createServer } from "./http/createServer.js";

const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) {
  console.error("Missing GEMINI_API_KEY in environment. Copy .env.example to .env and add your key.");
  process.exit(1);
}

const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
const port = Number(process.env.PORT) || 8084;

const helpdeskAgent = createHelpdeskAgent({ apiKey, model });
const app = createServer({ askHelpdesk: helpdeskAgent.ask });

app.listen(port, () => {
  console.info(`University Helpdesk Agent listening on port ${port} (model: ${model})`);
});
