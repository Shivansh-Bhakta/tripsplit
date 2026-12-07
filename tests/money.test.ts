import { expect, it } from "vitest";
import {
  analysis,
  checkParticipant,
  counted,
  decimal,
  eligible,
  equalSplit,
  exactSplit,
  minor,
  money,
  remaining,
  settlement,
} from "../lib/money";
import type { Expense, Member } from "../lib/types";
const ids = ["Aman", "Riya", "Karan", "Neha"],
  zone = "Asia/Kolkata",
  date = "2026-12-04";
async function expense(
  title: string,
  total: bigint,
  payer: string,
  people: string[],
  day: string,
  fixed = false,
) {
  const split = await equalSplit(title, total, people);
  return {
    id: title,
    title,
    amount_minor: String(total),
    payer_id: payer,
    expense_date: day,
    category: "food",
    deleted_at: null,
    is_fixed_cost: fixed,
    shares: Object.entries(split).map(([member_id, v]) => ({
      member_id,
      share_minor: String(v),
      admin_override: false,
    })),
  } as Expense;
}
it("reproduces the Rajasthan example and fills zero-spend dates", async () => {
  const rows = await Promise.all([
    expense("hotel", 900000n, ids[0], ids.slice(0, 3), "2026-12-01", true),
    expense("dinner", 240000n, ids[1], ids.slice(0, 3), "2026-12-02"),
    expense("scooter", 120000n, ids[2], ids, date),
  ]);
  const a = analysis(ids, rows, date, "2026-12-01", "2026-12-06");
  expect(a.net).toEqual({
    Aman: 490000n,
    Riya: -170000n,
    Karan: -290000n,
    Neha: -30000n,
  });
  expect(a.daily["2026-12-03"]).toBe(0n);
  expect(
    settlement(a.net)
      .map((p) => [p.from, p.to, p.amount])
      .sort(),
  ).toEqual([
    ["Karan", "Aman", 290000n],
    ["Neha", "Aman", 30000n],
    ["Riya", "Aman", 170000n],
  ]);
});
it("uses inclusive local calendar days and explicit admin overrides", () => {
  const p = {
    name: "Neha",
    joined_at: "2026-12-03T19:00Z",
    left_at: "2026-12-05T18:29Z",
  } as Member;
  expect(eligible(p, date, zone)).toBe(true);
  expect(eligible(p, "2026-12-05", zone)).toBe(true);
  for (const d of ["2026-12-02", "2026-12-06"]) {
    expect(() => checkParticipant(p, d, zone, false, true)).toThrow();
    expect(() => checkParticipant(p, d, zone, true, false)).toThrow();
    expect(checkParticipant(p, d, zone, true, true)).toBe(true);
  }
});
it("rounds minor units using deterministic participant ordering", async () => {
  for (const [total, n] of [
    [100000, 3],
    [1, 3],
    [100, 7],
    [1000, 3],
  ]) {
    const people = Array.from({ length: n }, (_, i) => String(i));
    const v = await equalSplit("x", BigInt(total), people);
    expect(Object.values(v).reduce((a, b) => a + b, 0n)).toBe(BigInt(total));
    expect(await equalSplit("x", BigInt(total), people.reverse())).toEqual(v);
  }
  expect(minor("1000", "JPY")).toBe(1000n);
  expect(() => minor("1.2", "JPY")).toThrow();
  expect(() => exactSplit(10n, { a: 8n })).toThrow("short by 2");
  expect(decimal(1n, "INR")).toBe("0.01");
  expect(money("-1001", "INR")).toBe("−₹10.01");
  expect(minor("90071992547409.93", "INR")).toBe(9007199254740993n);
});
it("settles circular and independent debt groups and accounts for payment", async () => {
  const rows = await Promise.all(
    ["A", "B", "C"].map((id, i) =>
      expense(id, 100n, id, [["B", "C", "A"][i]], date),
    ),
  );
  expect(
    settlement(analysis(["A", "B", "C"], rows, date, date, date).net),
  ).toEqual([]);
  const nets = { a: -5n, b: 5n, c: -3n, d: 3n };
  expect(settlement(nets)).toHaveLength(2);
  expect(
    remaining(nets, [{ from_member: "a", to_member: "b", amount_minor: "2" }])
      .a,
  ).toBe(-3n);
});
it("preserves partial participation and includes future fixed costs only", async () => {
  const e = await expense("cab", 200n, "Karan", ids.slice(0, 2), date, true);
  expect(analysis(ids, [e], "2026-12-01", date, date).net).toEqual({
    Aman: -100n,
    Riya: -100n,
    Karan: 200n,
    Neha: 0n,
  });
  expect(counted({ ...e, is_fixed_cost: false }, "2026-12-01")).toBe(false);
  expect(counted({ ...e, deleted_at: date }, date)).toBe(false);
});
it("conserves shares, balances and settlement in 1000 generated cases", async () => {
  let seed = 42;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed;
  };
  for (let i = 0; i < 1000; i++) {
    const n = 1 + (next() % 4),
      payer = ids[next() % 4],
      total = BigInt(1 + (next() % 100000));
    const e = await expense(String(i), total, payer, ids.slice(0, n), date);
    const a = analysis(ids, [e], date, date, date);
    expect(e.shares.reduce((s, v) => s + BigInt(v.share_minor), 0n)).toBe(
      total,
    );
    const final = remaining(
      a.net,
      settlement(a.net).map((p) => ({
        from_member: p.from,
        to_member: p.to,
        amount_minor: String(p.amount),
      })),
    );
    expect(Object.values(final).every((v) => v === 0n)).toBe(true);
  }
});

it("handles zero, one-unit currencies, invalid shares and the large-group greedy fallback", async () => {
  expect(() => minor("0.0001", "KWD")).toThrow();
  expect(minor("1.001", "KWD")).toBe(1001n);
  expect(() => minor("1e5", "USD")).toThrow();
  expect(() => minor("9999999999999999999", "INR")).toThrow();
  expect(() => exactSplit(10n, { a: 11n })).toThrow("over by 1");
  expect(() => exactSplit(10n, { a: -1n, b: 11n })).toThrow();
  await expect(equalSplit("x", 1n, [])).rejects.toThrow();
  await expect(equalSplit("x", 1n, ["a", "a"])).rejects.toThrow();
  expect(settlement({ a: 0n })).toEqual([]);
  expect(() => settlement({ a: -1n })).toThrow();
  expect(money(1000n, "JPY")).toContain("1,000");
  const nets = Object.fromEntries(
    Array.from({ length: 18 }, (_, i) => [
      "person" + i,
      i % 2 === 0 ? 1n : -1n,
    ]),
  );
  const moves = settlement(nets);
  expect(moves).toHaveLength(9);
  expect(
    Object.values(
      remaining(
        nets,
        moves.map((p) => ({
          from_member: p.from,
          to_member: p.to,
          amount_minor: String(p.amount),
        })),
      ),
    ).every((x) => x === 0n),
  ).toBe(true);
  const bad = await expense("bad", 100n, "A", ["A"], date);
  bad.shares[0].share_minor = "99";
  expect(() => analysis(["A"], [bad], date, date, date)).toThrow();
});
