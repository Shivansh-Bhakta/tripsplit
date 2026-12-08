import { expenseInput, prepareExpense } from "../expense-draft";
import type { Snapshot } from "../types";
import { ApiError, rpc } from "./db";

export async function expenseAction(
  t: string,
  h: string,
  action: string,
  body: unknown,
) {
  if (["expenses/delete", "expenses/undo"].includes(action)) {
    const { id, expected_version } = expenseInput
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
  const draft = expenseInput.parse(body);
  const snapshot = await rpc<Snapshot>("ts_snapshot", { t, h });
  const prepared = await prepareExpense(draft, snapshot).catch(
    (error: unknown) => {
      throw new ApiError(
        "VALIDATION",
        error instanceof Error ? error.message : "Invalid split.",
        422,
      );
    },
  );

  return rpc("save_expense", {
    t,
    h,
    payload: prepared.payload,
    expected_version: prepared.expectedVersion,
    rev: snapshot.trip.revision,
  });
}
