import { spawn } from "node:child_process";
import { resolve } from "node:path";
const dbPort = process.env.DB_PORT || "55440",
  port = process.env.PORT || "3318";
const children = [];
function start(args, env) {
  const child = spawn(process.execPath, args, {
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  children.push(child);
  return child;
}
function stop(code = 0) {
  for (const child of children) child.kill();
  process.exit(code);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
const database = start(["scripts/local-db.mjs"], {
  DB_PORT: dbPort,
  TRIPSPLIT_DB_DIR: resolve(".local-pg"),
});
database.on("exit", (code) => stop(code || 0));
const url = "http://127.0.0.1:" + dbPort;
let ready = false;
for (let i = 0; i < 100; i++) {
  try {
    if ((await fetch(url + "/health")).ok) {
      ready = true;
      break;
    }
  } catch {}
  await new Promise((r) => setTimeout(r, 100));
}
if (!ready) stop(1);
start(
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", port],
  { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: "local-test-key" },
).on("exit", (code) => stop(code || 0));
