import express from "express";

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Create and configure the Express HTTP server for the University Helpdesk API.
 */
export function createServer({ askHelpdesk }) {
  if (typeof askHelpdesk !== "function") {
    throw new TypeError("createServer requires an askHelpdesk function.");
  }

  const app = express();
  app.use(express.json());

  app.use((err, _req, res, next) => {
    if (err?.type === "entity.parse.failed" || (err instanceof SyntaxError && err.status === 400 && "body" in err)) {
      return res.status(400).json({ error: "Invalid JSON payload." });
    }
    return next(err);
  });

  app.get("/health", (_req, res) => {
    return res.status(200).json({
      status: "ok",
      service: "university-helpdesk-agent",
    });
  });

  app.post("/helpdesk/chat", async (req, res) => {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({ error: "A JSON object with a non-empty prompt is required." });
    }

    const { prompt } = req.body;
    if (typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({ error: "A non-empty prompt string is required." });
    }

    try {
      const responseText = await askHelpdesk(prompt.trim());
      if (typeof responseText !== "string" || !responseText.trim()) {
        console.error("[http:helpdesk] Agent returned an empty response.");
        return res.status(502).json({ error: "AI service failed" });
      }

      return res.status(200).json({ response: responseText.trim() });
    } catch (error) {
      console.error("[http:helpdesk] Agent invocation failed:", error?.message ?? error);
      return res.status(502).json({ error: "AI service failed" });
    }
  });

  return app;
}
