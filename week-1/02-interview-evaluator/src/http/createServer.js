import express from "express";
import { validateEvaluationInput } from "../domain/evaluationInput.js";

/**
 * Creates the Express HTTP server for the AI Interview Feedback System.
 *
 * @param {{ evaluateInterview: (input: { topic: string, difficulty: string, question: string, candidateAnswer: string, referenceAnswer?: string }) => Promise<string>, logger?: Pick<Console, "error"> }} options
 * @returns {import("express").Express}
 */
export function createServer({ evaluateInterview, logger = console }) {
  if (typeof evaluateInterview !== "function") {
    throw new TypeError("An evaluateInterview function is required.");
  }

  const app = express();

  app.use(express.json());

  app.use((err, _req, res, next) => {
    if (
      err instanceof SyntaxError &&
      err.status === 400 &&
      ("body" in err || err.type === "entity.parse.failed")
    ) {
      return res.status(400).json({ error: "Malformed JSON request body." });
    }
    return next(err);
  });

  app.get("/health", (_req, res) => {
    return res.status(200).json({ status: "ok" });
  });

  app.post("/interview/evaluate", async (req, res) => {
    const validation = validateEvaluationInput(req.body);
    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    try {
      const response = await evaluateInterview(validation.value);
      if (typeof response !== "string" || !response.trim()) {
        return res.status(502).json({ error: "AI service returned an empty response." });
      }

      return res.status(200).json({ response: response.trim() });
    } catch (error) {
      logger.error("Interview evaluation failed:", error?.message || "Unknown error");
      return res.status(502).json({ error: "AI service failed." });
    }
  });

  app.use((_req, res) => {
    return res.status(404).json({ error: "Route not found." });
  });

  app.use((err, _req, res, _next) => {
    logger.error("Unhandled HTTP server error:", err?.message || "Unknown error");
    return res.status(500).json({ error: "Internal server error." });
  });

  return app;
}
