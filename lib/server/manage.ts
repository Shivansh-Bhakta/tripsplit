import { z } from "zod";
import { ApiError, hash, rpc, secret } from "./db";
import { tripFields } from "./identity";
import { categories, minor } from "../money";
export async function manage(t: string, h: string, op: string, input: unknown) {
  if (op === "add") {
    const { name } = z
        .object({ name: z.string().trim().min(1).max(90) })
        .parse(input),
      recoverySecret = secret();
    const memberId = await rpc("ts_add_member", {
      t,
      h,
      n: name,
      r: hash(recoverySecret),
    });
    return { memberId, recoverySecret };
  }
  let p: unknown;
  if (op === "settings") {
    const b = tripFields
      .pick({ name: true, start: true, end: true, currency: true })
      .extend({
        budget: z.string().max(24).default(""),
        categoryBudgets: z
          .partialRecord(z.enum(categories), z.string().max(24))
          .default({}),
      })
      .parse(input);
    if (
      b.end < b.start ||
      Date.parse(b.end) - Date.parse(b.start) > 3660 * 86400000
    )
      throw new ApiError(
        "INVALID",
        "Choose a valid trip date range within ten years.",
        422,
      );
    try {
      p = {
        ...b,
        budget_minor: b.budget ? String(minor(b.budget, b.currency)) : null,
        category_budgets: Object.fromEntries(
          Object.entries(b.categoryBudgets)
            .filter(([, v]) => v)
            .map(([k, v]) => [k, String(minor(v, b.currency))]),
        ),
      };
    } catch {
      throw new ApiError("INVALID", "Check the budget amounts.", 422);
    }
  } else if (["close", "reopen"].includes(op)) p = {};
  else if (["promote", "rejoin", "leave", "dates", "profile"].includes(op)) {
    const b = z
      .object({
        id: z.uuid(),
        at: z.iso.datetime().optional(),
        upi: z
          .string()
          .max(120)
          .regex(/^$|^[\w.\-]+@[\w.\-]+$/)
          .optional(),
      })
      .parse(input);
    if (op === "dates" && !b.at)
      throw new ApiError("INVALID", "A join date is required.", 422);
    p = b;
  } else throw new ApiError("NOT_FOUND", "Unknown operation.", 404);
  return rpc("ts_manage", { t, h, op, p });
}
