// Build Vercel : migrations si une base est branchée, puis next build.
import { spawnSync } from "node:child_process";

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", env: process.env });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (process.env.DATABASE_URL) run("node", ["scripts/migrate.mjs"]);
else if (process.env.VERCEL_ENV === "production") {
  console.error("DATABASE_URL est obligatoire en production.");
  process.exit(1);
} else console.log("Aucune DATABASE_URL : aperçu en mode démo (base en mémoire).");
run("npx", ["next", "build"]);
