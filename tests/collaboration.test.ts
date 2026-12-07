import { afterAll, beforeAll, it, expect } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { handle } from "../lib/server/dispatch";
import type { Identity } from "../lib/server/identity";
import type { Snapshot } from "../lib/types";
import { dayIn } from "../lib/money";
let db: ChildProcess, admin: Identity, member: Identity, trip: string;
async function call(path: string, body?: unknown, actor = admin) {
  return handle(
    new Request("http://test/" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: actor ? { authorization: "Bearer " + actor.sessionToken } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    path.split("/"),
  );
}
const snap = async (): Promise<Snapshot> => (await call(trip)).json();
beforeAll(async () => {
  process.env.SUPABASE_URL = "http://127.0.0.1:55443";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test-key";
  db = spawn(process.execPath, ["scripts/local-db.mjs"], {
    env: { ...process.env, DB_PORT: "55443" },
    stdio: "inherit",
  });
  for (let i = 0; i < 150; i++) {
    if (
      await fetch(process.env.SUPABASE_URL + "/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const res = await call("demo", {});
  expect(res.status).toBe(200);
  admin = await res.json();
  trip = "trips/" + admin.tripId;
  member = await (
    await call("join", { code: admin.code, name: "Late traveller" })
  ).json();
});
afterAll(() => db?.kill());
it("serializes concurrent inserts and rejects stale row edits with the current row", async () => {
  const s = await snap(),
    anchor = s.stops[1],
    start = { after: anchor.id, expected_version: 0 };
  const added = await Promise.all(
    ["One", "Two"].map((name) => call(trip + "/stops", { ...start, name })),
  );
  expect(added.map((r) => r.status)).toEqual([200, 200]);
  const result = await snap(),
    slice = result.stops.slice(2, 4);
  expect(new Set(slice.map((p) => p.name))).toEqual(new Set(["One", "Two"]));
  expect(new Set(result.stops.map((p) => p.position)).size).toBe(
    result.stops.length,
  );
  expect(slice.every((p) => p.mode_to_next === anchor.mode_to_next)).toBe(true);
  const change = await Promise.all(
    ["bus", "flight"].map((mode_to_next) =>
      call(trip + "/stops", {
        id: anchor.id,
        expected_version: anchor.version,
        mode_to_next,
      }),
    ),
  );
  expect(change.map((r) => r.status).sort()).toEqual([200, 409]);
  const conflict = await change.find((r) => r.status === 409)!.json();
  expect(conflict.error.details.version).toBe(anchor.version + 1);
});
it("enforces late join dates, exact totals, deleted balances and explicit admin overrides", async () => {
  const s = await snap(),
    expense = {
      id: crypto.randomUUID(),
      expected_version: 0,
      title: "Earlier meal",
      amount: "10.01",
      category: "food",
      expense_date: s.trip.start_date,
      payer_id: admin.memberId,
      split_type: "equal",
      is_fixed_cost: false,
      participants: [{ id: member.memberId, override: true }],
    };
  expect((await call(trip + "/expenses", expense, member)).status).toBe(422);
  expect(
    (
      await call(
        trip + "/expenses",
        { ...expense, participants: [{ id: member.memberId }] },
        admin,
      )
    ).status,
  ).toBe(422);
  expect((await call(trip + "/expenses", expense, admin)).status).toBe(200);
  expect(
    (await snap()).expenses.find((e) => e.id === expense.id)?.shares[0]
      .admin_override,
  ).toBe(true);
  expect(
    (
      await call(trip + "/expenses", {
        ...expense,
        expected_version: 1,
        split_type: "exact",
        participants: [{ id: member.memberId, override: true, amount: "9" }],
      })
    ).status,
  ).toBe(422);
  expect(
    (
      await call(trip + "/expenses/delete", {
        id: expense.id,
        expected_version: 1,
      })
    ).status,
  ).toBe(200);
  expect(
    (await snap()).expenses.find((e) => e.id === expense.id)?.deleted_at,
  ).toBeTruthy();
  expect(
    (
      await call(trip + "/expenses/undo", {
        id: expense.id,
        expected_version: 2,
      })
    ).status,
  ).toBe(200);
});
it("supports backup admins and freezes edits on close", async () => {
  expect((await call(trip + "/manage/close", {}, member)).status).toBe(403);
  expect(
    (await call(trip + "/manage/leave", { id: admin.memberId })).status,
  ).toBe(422);
  expect(
    (await call(trip + "/manage/promote", { id: member.memberId })).status,
  ).toBe(200);
  expect((await call(trip + "/manage/close", {}, member)).status).toBe(200);
  const s = await snap();
  expect(
    (
      await call(trip + "/stops", {
        name: "blocked",
        after: s.stops[0].id,
        expected_version: 0,
      })
    ).status,
  ).toBe(403);
  expect((await call("join", { code: admin.code, name: "New" })).status).toBe(
    404,
  );
  const report = await (await call("report/" + s.trip.report_key)).json();
  expect(report.name).toBe("Rajasthan Trip");
  expect(JSON.stringify(report)).not.toMatch(
    /join_code|token|recovery|upi_id|report_key/,
  );
  expect((await call(trip + "/manage/reopen", {}, member)).status).toBe(200);
  expect((await call("report/" + s.trip.report_key)).status).toBe(404);
  expect(dayIn(s.trip.closed_at!, s.trip.timezone)).toBeTruthy();
});

it("persists independent identical-valued payments for separate transfers only while due", async () => {
  const d: Identity = await (await call("demo", {})).json(),
    path = "trips/" + d.tripId,
    s: Snapshot = await (await call(path, undefined, d)).json();
  const from = s.members.find((m) => m.name === "Neha")!.id;
  const p = {
    from,
    to: d.memberId,
    amount: "10000",
    revision: s.trip.revision,
  };
  const race = await Promise.all([
    call(path + "/payments", p, d),
    call(path + "/payments", p, d),
  ]);
  expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
  const after: Snapshot = await (await call(path, undefined, d)).json();
  expect(after.payments).toHaveLength(1);
  expect(
    (
      await call(
        path + "/payments",
        { ...p, amount: "20001", revision: after.trip.revision },
        d,
      )
    ).status,
  ).toBe(422);
});
