import "dotenv/config";
import { createExpenseAgent } from "./ai/expenseAgent.js";
import { createServer } from "./http/createServer.js";

const PORT = Number(process.env.PORT) || 8085;

const assistant = createExpenseAgent();
const app = createServer({ assistant });

app.listen(PORT, () => {
  console.log(`AI Smart Expense Assistant running on http://localhost:${PORT}`);
});
