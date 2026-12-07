import { z } from "zod";
import {
  categories,
  minor,
  equalSplit,
  exactSplit,
  checkParticipant,
} from "../money";
import { ApiError, rpc } from "./db";
import type { Snapshot } from "../types";
const input = z.object({
  id: z.uuid(),
  expected_version: z.int().nonnegative(),
  title: z.string().trim().min(1).max(120),
  amount: z.string().max(25),
  category: z.enum(categories),
  expense_date: z.iso.date(),
  payer_id: z.uuid(),
  split_type: z.enum(["equal", "exact"]),
  is_fixed_cost: z.boolean(),
  notes: z.string().max(2000).default(""),
  receipt_url: z
    .url({ protocol: /^https?$/ })
    .max(2000)
    .nullable()
    .default(null),
  participants: z
    .array(
      z.object({
        id: z.uuid(),
        amount: z.string().max(25).optional(),
        override: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(500),
});
export async function expenseAction(
  t: string,
  h: string,
  action: string,
  body: unknown,
) {
  if (["expenses/delete", "expenses/undo"].includes(action)) {
    const { id, expected_version } = input
      .pick({ id: true, expected_version: true })
      .parse(body);
    return rpc("ts_expense_visibility", {
      t,
      h,
      eid: id,
      v: expected_version,
      undo: action.endsWith("undo"),
    });
  }
  if (action !== "expenses")
    throw new ApiError("NOT_FOUND", "Unknown operation.", 404);
  const p = input.parse(body),
    s = await rpc<Snapshot>("ts_snapshot", { t, h });
  const currency = s.trip.base_currency;
  let payload;
  try {
    const total = minor(p.amount, currency),
      ids = p.participants.map((x) => x.id);
    if (new Set(ids).size !== ids.length)
      throw Error("Duplicate participants.");
    const values =
      p.split_type === "equal"
        ? await equalSplit(p.id, total, ids)
        : exactSplit(
            total,
            Object.fromEntries(
              p.participants.map((x) => [
                x.id,
                minor(x.amount || "0", currency),
              ]),
            ),
          );
    const shares = p.participants.map((x) => {
      const m = s.members.find((m) => m.id === x.id);
      if (!m) throw Error("Unknown participant.");
      return {
        member_id: x.id,
        share_minor: String(values[x.id]),
        admin_override: checkParticipant(
          m,
          p.expense_date,
          s.trip.timezone,
          s.members.find((m) => m.id === s.me)?.role === "admin",
          x.override,
        ),
      };
    });
    payload = { ...p, amount_minor: String(total), shares };
  } catch (e) {
    throw new ApiError(
      "VALIDATION",
      e instanceof Error ? e.message : "Invalid split.",
      422,
    );
  }
  return rpc("save_expense", {
    t,
    h,
    payload,
    expected_version: p.expected_version,
    rev: s.trip.revision,
  });
}
