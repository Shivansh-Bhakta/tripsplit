import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
const chrome =
  process.env.CHROME_PATH ||
  "C:/Program Files/Google/Chrome/Application/chrome.exe";
const databasePort = process.env.TRIPSPLIT_TEST_DB_PORT || "4439";
const databaseUrl = "http://127.0.0.1:" + databasePort;
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 120000,
  expect: { timeout: 15000 },
  use: {
    baseURL: "http://127.0.0.1:3317",
    viewport: { width: 1360, height: 900 },
    launchOptions: existsSync(chrome) ? { executablePath: chrome } : {},
    trace: "off",
    screenshot: "off",
  },
  webServer: [
    {
      command: "node scripts/local-db.mjs",
      url: databaseUrl + "/health",
      env: { DB_PORT: databasePort, TRIPSPLIT_DB_DIR: "" },
      reuseExistingServer: false,
    },
    {
      command:
        "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3317",
      url: "http://127.0.0.1:3317",
      reuseExistingServer: false,
      env: {
        SUPABASE_URL: databaseUrl,
        SUPABASE_SERVICE_ROLE_KEY: "local-test-key",
      },
    },
  ],
});
