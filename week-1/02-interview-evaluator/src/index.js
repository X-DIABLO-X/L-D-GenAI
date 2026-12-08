import "dotenv/config";
import { createInterviewEvaluator, createLangChainChatModel } from "./ai/interviewCoach.js";
import { createServer } from "./http/createServer.js";

const PORT = Number(process.env.PORT) || 8082;

const llm = createLangChainChatModel(process.env);
const evaluateInterview = createInterviewEvaluator({ llm });
const app = createServer({ evaluateInterview });

app.listen(PORT, () => {
  console.log(`Interview evaluator server listening on http://localhost:${PORT}`);
});
