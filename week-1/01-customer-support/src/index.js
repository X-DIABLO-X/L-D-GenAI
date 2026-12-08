import 'dotenv/config';
import {
  createGeminiClient,
  createReplyResponder,
  DEFAULT_GEMINI_MODEL,
} from './ai/geminiSupportResponder.js';
import { createServer } from './http/createServer.js';

function parsePort(rawValue) {
  if (!rawValue) {
    return 8081;
  }

  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid PORT environment variable: "${rawValue}".`);
  }

  return parsed;
}

function bootstrap() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    console.error('Startup failed: GEMINI_API_KEY is missing or empty.');
    process.exit(1);
  }

  const port = parsePort(process.env.PORT);
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

  const geminiClient = createGeminiClient(apiKey);
  const responder = createReplyResponder({ client: geminiClient, model });
  const app = createServer({
    responder,
    logger: {
      error: (message) => console.error(message),
    },
  });

  app.listen(port, () => {
    console.log(`Customer support assistant listening on http://localhost:${port} (model: ${model})`);
  });
}

bootstrap();
