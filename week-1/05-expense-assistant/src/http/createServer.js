import express from "express";

/**
 * Create the Express HTTP server for the AI Smart Expense Assistant.
 */
export function createServer({ assistant } = {}) {
  if (!assistant || typeof assistant.ask !== "function") {
    throw new TypeError("createServer requires an initialized assistant with an ask() method.");
  }

  const app = express();
  app.use(express.json());

  app.use((err, _req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
      return res.status(400).json({
        error: "Malformed JSON request body.",
      });
    }
    return next(err);
  });

  app.get("/health", (_req, res) => {
    res.status(200).json({
      status: "ok",
      service: "expense-assistant",
    });
  });

  app.post("/expenses/chat", async (req, res) => {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({
        error: "Request body must be a JSON object.",
      });
    }

    const { prompt, authorizeExpenseWrite } = req.body;

    if (typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({
        error: "A non-empty string prompt is required.",
      });
    }

    if (authorizeExpenseWrite !== undefined && typeof authorizeExpenseWrite !== "boolean") {
      return res.status(400).json({
        error: "authorizeExpenseWrite must be a boolean when provided.",
      });
    }

    try {
      const responseText = await assistant.ask(prompt.trim(), {
        authorizeExpenseWrite: authorizeExpenseWrite === true,
      });

      if (typeof responseText !== "string" || !responseText.trim()) {
        console.error("Expense assistant returned an empty response.");
        return res.status(502).json({
          error: "AI service returned an empty response.",
        });
      }

      return res.status(200).json({
        response: responseText.trim(),
      });
    } catch (error) {
      console.error("Expense assistant invocation failed:", error?.message || error);
      return res.status(502).json({
        error: "AI service failed to process the request.",
      });
    }
  });

  app.use((err, _req, res, _next) => {
    console.error("Unhandled HTTP server error:", err?.message || err);
    return res.status(500).json({
      error: "Internal server error.",
    });
  });

  return app;
}
