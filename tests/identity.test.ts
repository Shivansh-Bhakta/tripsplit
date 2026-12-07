import { beforeAll, afterAll, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { handle } from "../lib/server/dispatch";
import type { Identity } from "../lib/server/identity";
let db: ChildProcess, admin: Identity, member: Identity;
const base = "http://127.0.0.1:55442";
async function call(path: string, body?: unknown, session?: string) {
  const req = new Request("http://test/api/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: session ? { authorization: "Bearer " + session } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handle(req, path.split("/"));
}
beforeAll(async () => {
  process.env.SUPABASE_URL = base;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test-key";
  db = spawn(process.execPath, ["scripts/local-db.mjs"], {
    env: { ...process.env, DB_PORT: "55442" },
    stdio: "inherit",
  });
  for (let i = 0; i < 150; i++) {
    if (
      await fetch(base + "/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await new Promise((r) => setTimeout(r, 100));
  }
  admin = await (
    await call("trips", {
      name: "Test",
      origin: "Delhi",
      destination: "Jaipur",
      yourName: "Aman",
      start: "2026-12-01",
      end: "2026-12-07",
      currency: "INR",
    })
  ).json();
  expect(admin.recoverySecret).toHaveLength(43);
  expect(admin.sessionToken).not.toBe(admin.recoverySecret);
  member = await (
    await call("join", { code: admin.code, name: "Aman" })
  ).json();
});
afterAll(() => {
  db?.kill();
});
it("shared invite always creates a new member even with an identical name", async () => {
  expect(member.memberId).not.toBe(admin.memberId);
  expect(
    (
      await call("join", {
        code: admin.code,
        name: "Aman",
        memberId: admin.memberId,
      })
    ).status,
  ).toBe(422);
  const data = await (
    await call("trips/" + admin.tripId, undefined, member.sessionToken)
  ).json();
  expect(
    data.members.find((m: { id: string }) => m.id === member.memberId).role,
  ).toBe("member");
  expect(JSON.stringify(data)).not.toMatch(/token_hash|recovery_hash/);
});
it("returns identical generic errors for wrong secrets, malformed input and session tokens", async () => {
  for (const secret of ["x", "A".repeat(43), admin.sessionToken]) {
    const res = await call("recover", { secret });
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("RECOVERY_FAILED");
  }
});
it("denies non-admin reissue of another member", async () => {
  expect(
    (
      await call(
        "trips/" + admin.tripId + "/recovery",
        { memberId: admin.memberId },
        member.sessionToken,
      )
    ).status,
  ).toBe(403);
});
it("recovers on multiple devices and rotation revokes old link and every prior session", async () => {
  const path = "trips/" + admin.tripId;
  const tokens = [member.sessionToken];
  for (let i = 0; i < 2; i++) {
    const r = await call("recover", { secret: member.recoverySecret });
    expect(r.status).toBe(200);
    tokens.push((await r.json()).sessionToken);
  }
  expect(new Set(tokens).size).toBe(3);
  const next = await (
    await call(path + "/recovery", { memberId: member.memberId }, tokens[1])
  ).json();
  expect(next.self).toBe(true);
  expect(
    (await call("recover", { secret: member.recoverySecret })).status,
  ).toBe(400);
  for (const token of tokens)
    expect((await call(path, undefined, token)).status).toBe(401);
  expect((await call(path, undefined, next.sessionToken)).status).toBe(200);
  const reissued = await (
    await call(
      path + "/recovery",
      { memberId: member.memberId },
      admin.sessionToken,
    )
  ).json();
  expect(reissued.sessionToken).toBeUndefined();
  expect((await call(path, undefined, next.sessionToken)).status).toBe(401);
  expect(
    (await call("recover", { secret: reissued.recoverySecret })).status,
  ).toBe(200);
  const snapshot = await (
    await call(path, undefined, admin.sessionToken)
  ).json();
  expect(snapshot.activity[0].summary).toContain("reissued a recovery link");
});

it("rate limits repeated recoveries with exactly the generic failure body", async () => {
  const expected = {
    error: {
      code: "RECOVERY_FAILED",
      message: "Unable to recover this membership.",
    },
  };
  const responses = await Promise.all(
    Array.from({ length: 13 }, () =>
      call("recover", { secret: "B".repeat(43) }),
    ),
  );
  for (const response of responses) {
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(expected);
  }
  const limited = await call("recover", { secret: admin.recoverySecret });
  expect(limited.status).toBe(400);
  expect(await limited.json()).toEqual(expected);
});
