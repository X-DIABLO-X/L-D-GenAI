import express from "express";

/**
 * Validates the POST /shopping/chat request body before invoking the agent.
 */
export function validateChatRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      valid: false,
      error: "Request body must be a JSON object with a non-empty 'prompt' string.",
    };
  }

  if (typeof body.prompt !== "string" || !body.prompt.trim()) {
    return {
      valid: false,
      error: "A non-empty string 'prompt' field is required.",
    };
  }

  return {
    valid: true,
    prompt: body.prompt.trim(),
  };
}

/**
 * Builds the Express application with an injected shopping advisor handler.
 */
export function createServer({ invokeAdvisor }) {
  if (typeof invokeAdvisor !== "function") {
    throw new TypeError("createServer requires an invokeAdvisor function.");
  }

  const app = express();
  app.use(express.json());

  app.use((err, _req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
      return res.status(400).json({ error: "Invalid JSON payload." });
    }
    return next(err);
  });

  app.get("/health", (_req, res) => {
    return res.status(200).json({ status: "ok" });
  });

  app.post("/shopping/chat", async (req, res) => {
    const validation = validateChatRequest(req.body);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    try {
      const reply = await invokeAdvisor(validation.prompt);
      const trimmedReply = typeof reply === "string" ? reply.trim() : "";

      if (!trimmedReply) {
        return res
          .status(502)
          .json({ error: "AI shopping advisor returned an empty response." });
      }

      return res.status(200).json({ response: trimmedReply });
    } catch (error) {
      console.error(
        "Shopping advisor request failed:",
        error?.message || "Unknown upstream error",
      );
      return res
        .status(502)
        .json({ error: "Failed to process shopping advisor request." });
    }
  });

  return app;
}
