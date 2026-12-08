import express from "express";
import { runCareerAnalysis } from "../ai/careerAgent.js";
import { validateCareerProfile } from "../domain/careerProfile.js";

/**
 * Creates the Express application with JSON parsing, health check,
 * career analysis endpoint, and uniform JSON error handling.
 */
export function createServer({ agent, runtime, logger = console } = {}) {
  const resolvedAgent = agent ?? runtime?.agent;
  if (!resolvedAgent || typeof resolvedAgent.invoke !== "function") {
    throw new TypeError("createServer requires an agent (or runtime.agent) with an invoke(input) method.");
  }

  const app = express();

  app.use(express.json({ limit: "100kb" }));

  app.get("/health", (_req, res) => {
    res.status(200).json({
      status: "ok",
      service: "03-career-research",
    });
  });

  app.post("/career/analyze", async (req, res) => {
    const validation = validateCareerProfile(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: validation.error,
      });
    }

    try {
      const response = await runCareerAnalysis(resolvedAgent, validation.profile, { logger });
      return res.status(200).json({ response });
    } catch (error) {
      logger.error?.("[career-api] Career analysis failed:", error?.message || "Unknown error");
      return res.status(502).json({
        error: "AI career research service failed to produce a valid response.",
      });
    }
  });

  app.use((_req, res) => {
    res.status(404).json({
      error: "Route not found.",
    });
  });

  app.use((err, _req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
      return res.status(400).json({
        error: "Malformed JSON request body.",
      });
    }

    if (err?.type === "entity.too.large") {
      return res.status(413).json({
        error: "Request body is too large.",
      });
    }

    return next(err);
  });

  app.use((err, _req, res, _next) => {
    logger.error?.("[career-api] Unhandled server error:", err?.message || "Unknown error");
    res.status(500).json({
      error: "Internal server error.",
    });
  });

  return app;
}
