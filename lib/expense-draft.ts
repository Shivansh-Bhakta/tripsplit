import { z } from "zod";
import {
  categories,
  checkParticipant,
  equalSplit,
  exactSplit,
  minor,
} from "./money";
import type { Snapshot, Share } from "./types";

export const expenseInput = z.object({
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

type ExpenseDraft = z.infer<typeof expenseInput>;
type SplitContext = Pick<Snapshot, "members" | "me"> & {
  trip: Pick<Snapshot["trip"], "timezone" | "base_currency">;
};

export async function prepareExpense(
  draft: ExpenseDraft,
  context: SplitContext,
) {
  const { participants, amount, expected_version, ...fields } = draft;
  const memberIds = participants.map((person) => person.id);
  if (new Set(memberIds).size !== memberIds.length)
    throw new Error("Duplicate participants.");

  const members = new Map(context.members.map((member) => [member.id, member]));
  const admin = members.get(context.me)?.role === "admin";
  const total = minor(amount, context.trip.base_currency);
  const allocations =
    fields.split_type === "equal"
      ? await equalSplit(fields.id, total, memberIds)
      : exactSplit(
          total,
          Object.fromEntries(
            participants.map((person) => [
              person.id,
              minor(person.amount || "0", context.trip.base_currency),
            ]),
          ),
        );

  const shares: Share[] = participants.map((person) => {
    const member = members.get(person.id);
    if (!member) throw new Error("Unknown participant.");
    return {
      member_id: member.id,
      share_minor: String(allocations[member.id]),
      admin_override: checkParticipant(
        member,
        fields.expense_date,
        context.trip.timezone,
        admin,
        person.override,
      ),
    };
  });
  return {
    expectedVersion: expected_version,
    payload: { ...fields, amount_minor: String(total), shares },
  };
}
