import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { status, error } = spawnSync(
  process.execPath,
  [require.resolve("@playwright/test/cli"), "test", "-g", "shared trip"],
  {
    stdio: "inherit",
    env: { ...process.env, TRIPSPLIT_SCREENSHOTS: "1" },
  },
);
if (error) throw error;
process.exitCode = status ?? 1;
