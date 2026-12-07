import { z } from "zod";
import type { Expense, Snapshot } from "./types";
import { categories, minor, equalSplit, exactSplit } from "./money";
const draft = z.object({
  id: z.uuid(),
  title: z.string(),
  amount: z.string(),
  expense_date: z.string(),
  category: z.enum(categories),
  payer_id: z.uuid(),
  split_type: z.enum(["exact", "equal"]),
  is_fixed_cost: z.boolean(),
  notes: z.string().optional(),
  receipt_url: z.string().nullable().optional(),
  participants: z.array(
    z.object({
      id: z.uuid(),
      amount: z.string().optional(),
      override: z.boolean().optional(),
    }),
  ),
});
export async function pendingExpenses(
  s: Snapshot,
  action: string,
  body: Record<string, unknown>,
) {
  if (action === "expenses/delete" || action === "expenses/undo")
    return s.expenses.map((e) =>
      e.id === body.id
        ? {
            ...e,
            deleted_at: action.endsWith("undo")
              ? null
              : new Date().toISOString(),
          }
        : e,
    );
  const result = draft.safeParse(body);
  if (!result.success) return s.expenses;
  const p = result.data,
    cur = s.trip.base_currency,
    total = minor(p.amount, cur);
  const shares =
    p.split_type === "equal"
      ? await equalSplit(
          p.id,
          total,
          p.participants.map((m) => m.id),
        )
      : exactSplit(
          total,
          Object.fromEntries(
            p.participants.map((m) => [m.id, minor(m.amount || "0", cur)]),
          ),
        );
  const old = s.expenses.find((e) => e.id === p.id);
  const expense: Expense = {
    id: p.id,
    title: p.title,
    payer_id: p.payer_id,
    amount_minor: String(total),
    expense_date: p.expense_date,
    category: p.category,
    created_by: old?.created_by || s.me,
    notes: p.notes || "",
    receipt_url: p.receipt_url || null,
    is_fixed_cost: p.is_fixed_cost,
    split_type: p.split_type,
    deleted_at: null,
    version: (old?.version || 0) + 1,
    shares: p.participants.map((m) => ({
      member_id: m.id,
      share_minor: String(shares[m.id]),
      admin_override: !!m.override,
    })),
  };
  return [expense, ...s.expenses.filter((e) => e.id !== p.id)].sort((a, b) =>
    b.expense_date.localeCompare(a.expense_date),
  );
}
