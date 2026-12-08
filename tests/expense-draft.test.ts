import { expect, it } from "vitest";
import { expenseInput, prepareExpense } from "../lib/expense-draft";
import type { Member } from "../lib/types";

const aman: Member = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Aman",
  joined_at: "2026-12-01T10:00:00Z",
  role: "admin",
  upi_id: null,
  left_at: null,
};
const neha: Member = {
  ...aman,
  id: "00000000-0000-4000-8000-000000000002",
  name: "Neha",
  role: "member",
  joined_at: "2026-12-04T16:00:00Z",
};
const context = {
  trip: { timezone: "Asia/Kolkata", base_currency: "INR" },
  members: [aman, neha],
  me: aman.id,
};
const draft = expenseInput.parse({
  id: "00000000-0000-4000-8000-000000000003",
  expected_version: 2,
  title: " Dinner ",
  amount: "10.01",
  expense_date: "2026-12-02",
  category: "food",
  payer_id: aman.id,
  split_type: "exact",
  is_fixed_cost: false,
  participants: [
    { id: aman.id, amount: "7.50", override: true },
    { id: neha.id, amount: "2.51", override: true },
  ],
});

it("produces the same normalized write shape for preview and persistence", async () => {
  const { expectedVersion, payload } = await prepareExpense(draft, context);
  expect(expectedVersion).toBe(2);
  expect(payload).toMatchObject({
    title: "Dinner",
    amount_minor: "1001",
    shares: [
      { member_id: aman.id, share_minor: "750", admin_override: false },
      { member_id: neha.id, share_minor: "251", admin_override: true },
    ],
  });
});
it("rejects duplicate exact participants before one entry can overwrite the other", async () => {
  const duplicate = {
    ...draft,
    participants: [
      { id: aman.id, amount: "0", override: false },
      { id: aman.id, amount: "10.01", override: false },
    ],
  };
  await expect(prepareExpense(duplicate, context)).rejects.toThrow(
    "Duplicate participants",
  );
});
it("checks an override against the acting member and current membership", async () => {
  await expect(
    prepareExpense(draft, { ...context, me: neha.id }),
  ).rejects.toThrow("outside their trip dates");
  await expect(
    prepareExpense(draft, { ...context, members: [aman] }),
  ).rejects.toThrow("Unknown participant");
});
