// Loopback-only PostgREST test adapter. Executes the production SQL against PostgreSQL WASM.
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
const db = new PGlite(process.env.TRIPSPLIT_DB_DIR || undefined);
await db.exec(
  await readFile(new URL("../supabase/schema.sql", import.meta.url), "utf8"),
);
const server = createServer(async (req, res) => {
  res.setHeader("content-type", "application/json");
  if (req.url === "/health") {
    res.end("true");
    return;
  }
  const name = req.url?.split("/").pop();
  if (
    req.method !== "POST" ||
    !name ||
    !/^((ts_\w+)|(save_expense)|(save_stop)|(move_stop)|(delete_stop))$/.test(
      name,
    ) ||
    req.headers.apikey !== "local-test-key"
  ) {
    res.writeHead(403).end("{}");
    return;
  }
  try {
    let body = "";
    for await (const chunk of req) body += chunk;
    const args = JSON.parse(body);
    const keys = Object.keys(args);
    if (keys.some((k) => !/^\w+$/.test(k))) throw Error("invalid");
    const sql =
      "select " +
      name +
      "(" +
      keys.map((k, i) => k + " => $" + (i + 1)).join(",") +
      ") as value";
    const result = await db.query(
      sql,
      keys.map((k) =>
        typeof args[k] === "object" && args[k] !== null
          ? JSON.stringify(args[k])
          : args[k],
      ),
    );
    res.end(JSON.stringify(result.rows[0].value));
  } catch (e) {
    res
      .writeHead(400)
      .end(
        JSON.stringify({ code: e.code, message: e.message, details: e.detail }),
      );
  }
});
server.listen(Number(process.env.DB_PORT ?? 55439), "127.0.0.1", () => {
  const { port } = server.address();
  process.send?.({ port });
  console.log("Local PostgreSQL adapter ready");
});
