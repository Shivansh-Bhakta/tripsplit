import { expect, it } from "vitest";
import { settlement } from "../lib/money";

// Independent small-case oracle: settle the first open balance against each
// possible counterparty and take the shortest resulting sequence.
function fewestTransfers(balances: bigint[]): number {
  const [first, ...rest] = balances.filter((n) => n !== 0n);
  if (first === undefined) return 0;
  let best = Infinity;
  for (const [i, other] of rest.entries()) {
    if (first * other >= 0n) continue;
    const next = rest.slice();
    next[i] += first;
    best = Math.min(best, 1 + fewestTransfers(next));
  }
  return best;
}

it("matches exhaustive settlement and preserves deterministic tie order", () => {
  for (const a of [-3n, -1n, 0n, 2n])
    for (const b of [-2n, 0n, 1n, 4n])
      for (const c of [-3n, -1n, 1n, 3n])
        for (const d of [-2n, 0n, 2n]) {
          const balances = [a, b, c, d, -a - b - c - d];
          const entries = balances.map(
            (value, i) => ["person" + i, value] as const,
          );
          const plan = settlement(Object.fromEntries(entries));
          expect(plan).toHaveLength(fewestTransfers(balances));
          expect(settlement(Object.fromEntries(entries.reverse()))).toEqual(
            plan,
          );
          for (const { from, to, amount } of plan) {
            expect(amount).toBeGreaterThan(0n);
            balances[Number(from.slice(6))] += amount;
            balances[Number(to.slice(6))] -= amount;
          }
          expect(balances.every((n) => n === 0n)).toBe(true);
        }
});
