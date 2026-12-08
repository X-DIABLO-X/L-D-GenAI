import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const ASSIGNMENT_DIRS = [
  "week-1/01-customer-support",
  "week-1/02-interview-evaluator",
  "week-1/03-career-research",
  "week-1/04-university-helpdesk",
  "week-1/05-expense-assistant",
  "week-1/06-shopping-advisor",
];

const action = process.argv[2] || "test";
const npmArgs = action === "install" ? ["install", "--no-audit", "--no-fund"] : ["test"];

for (const relativeDir of ASSIGNMENT_DIRS) {
  const fullPath = resolve(process.cwd(), relativeDir);
  console.log(`\n=== Running "npm ${npmArgs.join(" ")}" in ${relativeDir} ===`);
  const result =
    process.platform === "win32"
      ? spawnSync("cmd.exe", ["/d", "/s", "/c", "npm", ...npmArgs], {
          cwd: fullPath,
          stdio: "inherit",
        })
      : spawnSync("npm", npmArgs, {
          cwd: fullPath,
          stdio: "inherit",
        });

  if (result.status !== 0) {
    console.error(`Command failed in ${relativeDir} with exit code ${result.status}`);
    process.exit(result.status ?? 1);
  }
}

console.log(`\nCompleted "${action}" across all ${ASSIGNMENT_DIRS.length} Week 1 assignments.`);
