import "dotenv/config";
import { createShoppingAdvisorRuntime } from "./ai/shoppingAgent.js";
import { createServer } from "./http/createServer.js";

const runtime = createShoppingAdvisorRuntime();
const app = createServer({ invokeAdvisor: runtime.ask });

const parsedPort = Number(process.env.PORT);
const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 8086;

app.listen(port, () => {
  console.log(
    `AI Shopping Advisor listening on http://localhost:${port} (model: ${runtime.modelName})`,
  );
});
