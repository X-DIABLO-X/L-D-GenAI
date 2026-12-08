import express from 'express';
import { parseSupportPayload } from '../domain/requestValidator.js';

/**
 * Builds the Express application with health check, JSON parsing safeguards,
 * input validation, and upstream error translation.
 */
export function createServer({ responder, logger = { error: () => {} } } = {}) {
  if (!responder || typeof responder.draftReply !== 'function') {
    throw new TypeError('createServer requires a responder object with a draftReply method.');
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  // Catch malformed JSON before hitting route handlers so clients receive HTTP 400.
  app.use((err, _req, res, next) => {
    const isMalformedJson =
      (err instanceof SyntaxError && (err.status === 400 || err.statusCode === 400)) ||
      err?.type === 'entity.parse.failed';

    if (isMalformedJson) {
      return res.status(400).json({ error: 'Invalid JSON syntax in request body.' });
    }

    return next(err);
  });

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.post('/support/reply', async (req, res) => {
    const validation = parseSupportPayload(req.body);
    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    try {
      const reply = await responder.draftReply(validation.data);
      return res.status(200).json({ response: reply });
    } catch (error) {
      logger?.error?.(`Support reply generation failed: ${error?.message || 'Unknown error'}`);
      return res.status(502).json({
        error: 'Unable to generate a customer support reply right now. Please try again later.',
      });
    }
  });

  app.use((err, _req, res, _next) => {
    logger?.error?.(`Unhandled request error: ${err?.message || 'Unknown error'}`);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
