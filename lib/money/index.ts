import { formatInTimeZone } from "date-fns-tz";
import type { Expense, Member, Snapshot } from "../types";
export const categories = [
  "stay",
  "food",
  "transport",
  "activities",
  "shopping",
  "other",
] as const;
export const dayIn = (value: Date | string, timezone: string) =>
  formatInTimeZone(new Date(value), timezone, "yyyy-MM-dd");
export const eligible = (
  person: Pick<Member, "joined_at" | "left_at">,
  date: string,
  timezone: string,
) =>
  dayIn(person.joined_at, timezone) <= date &&
  (!person.left_at || date <= dayIn(person.left_at, timezone));
export const counted = (
  e: Pick<Expense, "deleted_at" | "expense_date" | "is_fixed_cost">,
  today: string,
) => !e.deleted_at && (e.expense_date <= today || e.is_fixed_cost);
export const exponent = (currency: string) =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;
export function minor(input: string, currency: string) {
  const places = exponent(currency);
  if (!/^\d{1,19}(\.\d+)?$/.test(input))
    throw Error("Enter a positive amount using digits.");
  const [whole, fraction = ""] = input.split(".");
  if (fraction.length > places)
    throw Error("Too many decimal places for " + currency + ".");
  const value = BigInt(whole + fraction.padEnd(places, "0"));
  if (value > 9223372036854775807n)
    throw Error("Amount exceeds the supported range.");
  return value;
}
export function decimal(value: bigint, currency: string) {
  const p = exponent(currency),
    raw = (value < 0n ? -value : value).toString().padStart(p + 1, "0");
  return (
    (value < 0n ? "-" : "") + (p ? raw.slice(0, -p) + "." + raw.slice(-p) : raw)
  );
}
export function money(value: bigint | string, currency: string) {
  const n = BigInt(value),
    s = decimal(n < 0n ? -n : n, currency),
    [whole, fraction] = s.split(".");
  const symbol =
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
    })
      .formatToParts(0)
      .find((p) => p.type === "currency")?.value || currency;
  return (
    (n < 0n ? "−" : "") +
    symbol +
    BigInt(whole).toLocaleString("en-IN") +
    (fraction && Number(fraction) !== 0 ? "." + fraction : "")
  );
}
export async function equalSplit(id: string, total: bigint, ids: string[]) {
  if (!ids.length || new Set(ids).size !== ids.length || total <= 0n)
    throw Error("Select distinct participants and a positive amount.");
  const ranked = await Promise.all(
    ids.map(async (member) => {
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(id + member),
      );
      return {
        member,
        rank: Array.from(new Uint8Array(digest), (b) =>
          b.toString(16).padStart(2, "0"),
        ).join(""),
      };
    }),
  );
  ranked.sort((a, b) =>
    a.rank < b.rank
      ? -1
      : a.rank > b.rank
        ? 1
        : a.member.localeCompare(b.member),
  );
  const n = BigInt(ids.length);
  const result = Object.fromEntries(
    ranked.map(({ member }, i) => [
      member,
      total / n + (BigInt(i) < total % n ? 1n : 0n),
    ]),
  );
  exactSplit(total, result);
  return result;
}
export function exactSplit(total: bigint, shares: Record<string, bigint>) {
  if (
    total <= 0n ||
    !Object.keys(shares).length ||
    Object.values(shares).some((v) => v < 0n)
  )
    throw Error("Enter a positive total and non-negative shares.");
  const diff = total - Object.values(shares).reduce((a, b) => a + b, 0n);
  if (diff)
    throw Error(
      "Shares are " +
        (diff > 0n ? "short by " : "over by ") +
        (diff < 0n ? -diff : diff) +
        " minor units.",
    );
  return shares;
}
export function checkParticipant(
  person: Member,
  date: string,
  zone: string,
  admin: boolean,
  override: boolean,
) {
  const outside = !eligible(person, date, zone);
  if (outside && !(admin && override))
    throw Error(person.name + " is outside their trip dates.");
  return outside;
}
export function analysis(
  ids: string[],
  expenses: Expense[],
  today: string,
  start: string,
  end: string,
) {
  const paid: Record<string, bigint> = {},
    used: Record<string, bigint> = {},
    net: Record<string, bigint> = {},
    daily: Record<string, bigint> = {},
    byCategory: Record<string, bigint> = {};
  let total = 0n,
    planned = 0n;
  for (const id of ids) {
    paid[id] = 0n;
    used[id] = 0n;
  }
  for (const c of categories) byCategory[c] = 0n;
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  for (let i = 0; i < days; i++)
    daily[
      new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10)
    ] = 0n;
  for (const e of expenses.filter((e) => counted(e, today))) {
    const amount = BigInt(e.amount_minor);
    total += amount;
    paid[e.payer_id] += amount;
    byCategory[e.category] += amount;
    daily[e.expense_date] = (daily[e.expense_date] ?? 0n) + amount;
    if (e.expense_date > today) planned += amount;
    for (const s of e.shares) used[s.member_id] += BigInt(s.share_minor);
  }
  for (const id of ids) net[id] = paid[id] - used[id];
  if (Object.values(net).reduce((a, b) => a + b, 0n) !== 0n)
    throw Error("Expense balances do not sum to zero.");
  const average = (n: number) =>
    n > 0 ? (total + BigInt(Math.floor(n / 2))) / BigInt(n) : 0n;
  return {
    total,
    planned,
    paid,
    used,
    net,
    daily,
    byCategory,
    days,
    perDay: average(days),
    perPersonDay: average(days * ids.length),
  };
}
export function tripAnalysis(
  snapshot: Pick<Snapshot, "trip" | "expenses" | "members">,
  today: string,
) {
  return analysis(
    snapshot.members.map((member) => member.id),
    snapshot.expenses,
    today,
    snapshot.trip.start_date,
    snapshot.trip.end_date,
  );
}
export { remaining, settlement, type Transfer } from "./settlement";
