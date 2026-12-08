import { fork, type ChildProcess } from "node:child_process";
import { afterAll, beforeAll, vi } from "vitest";

// Bind to an OS-assigned port. Each suite owns its process and in-memory database.
export function setupTestDatabase() {
  let child: ChildProcess | undefined;
  beforeAll(async () => {
    const database = fork("scripts/local-db.mjs", [], {
      execArgv: [],
      env: { ...process.env, DB_PORT: "0", TRIPSPLIT_DB_DIR: "" },
    });
    child = database;
    const port = await new Promise<number>((resolve, reject) => {
      database.once("error", reject);
      database.once("exit", (code) =>
        reject(new Error("Test database exited before startup: " + code)),
      );
      database.once("message", (message: { port: number }) =>
        resolve(message.port),
      );
    });
    vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:" + port);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "local-test-key");
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    if (child && child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise<void>((resolve) =>
        child!.once("exit", () => resolve()),
      );
      child.kill();
      await stopped;
    }
  });
}
