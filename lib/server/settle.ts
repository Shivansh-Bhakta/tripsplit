import { z } from "zod";
import { analysis, dayIn, remaining, settlement } from "../money";
import { rpc, ApiError } from "./db";
import type { Expense, Payment, Snapshot } from "../types";
export async function payment(t: string, h: string, input: unknown) {
  const p = z
      .object({
        from: z.uuid(),
        to: z.uuid(),
        amount: z.string().regex(/^[1-9]\d{0,18}$/),
        revision: z.int(),
      })
      .parse(input),
    s = await rpc<Snapshot>("ts_snapshot", { t, h });
  if (s.trip.revision !== p.revision)
    throw new ApiError(
      "CONFLICT",
      "The settlement changed. Refresh the plan.",
      409,
    );
  const a = analysis(
      s.members.map((m) => m.id),
      s.expenses,
      dayIn(s.trip.closed_at || new Date(), s.trip.timezone),
      s.trip.start_date,
      s.trip.end_date,
    ),
    plan = settlement(remaining(a.net, s.payments)),
    match = plan.find((x) => x.from === p.from && x.to === p.to);
  if (!match || BigInt(p.amount) > match.amount)
    throw new ApiError(
      "INVALID",
      "Enter an amount within the suggested transfer.",
      422,
    );
  return rpc("ts_pay", { t, h, p, rev: p.revision });
}
export async function report(k: string) {
  const d = await rpc<{
    name: string;
    currency: string;
    timezone: string;
    start: string;
    end: string;
    closed: string;
    members: { id: string; name: string }[];
    expenses: Expense[];
    payments: Payment[];
  }>("ts_report", { k });
  const a = analysis(
      d.members.map((m) => m.id),
      d.expenses,
      dayIn(d.closed, d.timezone),
      d.start,
      d.end,
    ),
    net = remaining(a.net, d.payments);
  return {
    name: d.name,
    currency: d.currency,
    total: String(a.total),
    members: d.members.map((m) => ({
      name: m.name,
      paid: String(a.paid[m.id]),
      used: String(a.used[m.id]),
    })),
    plan: settlement(net).map((p) => ({
      from: d.members.find((m) => m.id === p.from)!.name,
      to: d.members.find((m) => m.id === p.to)!.name,
      amount: String(p.amount),
    })),
  };
}
