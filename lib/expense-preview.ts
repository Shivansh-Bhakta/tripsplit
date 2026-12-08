import { expenseInput, prepareExpense } from "./expense-draft";
import type { Expense, Snapshot } from "./types";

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
  const result = expenseInput.safeParse(body);
  if (!result.success) return s.expenses;
  // The server rechecks the current membership even when its cached preview is stale.
  const prepared = await prepareExpense(result.data, s).catch(() => null);
  if (!prepared) return s.expenses;
  const { payload } = prepared;
  const old = s.expenses.find((expense) => expense.id === payload.id);
  const expense: Expense = {
    ...payload,
    created_by: old?.created_by ?? s.me,
    deleted_at: null,
    version: (old?.version ?? 0) + 1,
  };
  return [expense, ...s.expenses.filter((e) => e.id !== payload.id)].sort(
    (a, b) => b.expense_date.localeCompare(a.expense_date),
  );
}
