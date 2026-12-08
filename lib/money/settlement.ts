import type { Payment } from "../types";

export type Transfer = { from: string; to: string; amount: bigint };
export function remaining(
  nets: Record<string, bigint>,
  payments: Pick<Payment, "from_member" | "to_member" | "amount_minor">[],
) {
  const out = { ...nets };
  for (const p of payments) {
    out[p.from_member] += BigInt(p.amount_minor);
    out[p.to_member] -= BigInt(p.amount_minor);
  }
  return out;
}

const EXACT_PARTITION_LIMIT = 16;

// Each zero-sum prefix of a member ordering ends an independent group.
// For each subset, remember the last member of the ordering with the most groups.
function zeroSumGroups(ids: string[], net: Record<string, bigint>): string[][] {
  const subsetCount = 1 << ids.length;
  const sums: bigint[] = Array(subsetCount).fill(0n);
  const groupCounts = new Uint8Array(subsetCount);
  const lastMember = new Uint8Array(subsetCount);
  for (let mask = 1; mask < subsetCount; mask++) {
    const firstBit = mask & -mask;
    sums[mask] = sums[mask ^ firstBit] + net[ids[31 - Math.clz32(firstBit)]];
    let bestPrior = -1;
    for (let bits = mask; bits; bits &= bits - 1) {
      const bit = bits & -bits;
      const prior = groupCounts[mask ^ bit];
      if (prior > bestPrior) {
        bestPrior = prior;
        lastMember[mask] = 31 - Math.clz32(bit);
      }
    }
    groupCounts[mask] = bestPrior + Number(sums[mask] === 0n);
  }

  const groups: string[][] = [];
  let group: string[] = [];
  for (let mask = subsetCount - 1; mask; ) {
    const index = lastMember[mask];
    group.push(ids[index]);
    mask ^= 1 << index;
    if (sums[mask] === 0n) {
      groups.push(group);
      group = [];
    }
  }
  return groups;
}

function settleGroup(ids: string[], net: Record<string, bigint>): Transfer[] {
  // A single ordering resolves ties across all transfers. Scan for the largest
  // open debt and credit each round without sorting the group again.
  const balances = [...ids].sort((a,b)=>a.localeCompare(b)).map(id=>({id,balance:net[id]}));
  const transfers:Transfer[]=[];
  for (;;) {
    let debtor=balances[0], creditor=balances[0];
    for (const person of balances) {
      if(person.balance<debtor.balance) debtor=person;
      if(person.balance>=creditor.balance) creditor=person;
    }
    if(debtor.balance===0n) return transfers;
    const amount =
      -debtor.balance < creditor.balance ? -debtor.balance : creditor.balance;
    debtor.balance += amount;
    creditor.balance -= amount;
    transfers.push({ from: debtor.id, to: creditor.id, amount });
  }
}

export function settlement(net: Record<string, bigint>): Transfer[] {
  const ids = Object.keys(net)
    .filter((id) => net[id] !== 0n)
    .sort();
  if (!ids.length) return [];
  if (ids.reduce((sum, id) => sum + net[id], 0n) !== 0n)
    throw new Error("Unbalanced ledger.");
  const groups =
    ids.length <= EXACT_PARTITION_LIMIT ? zeroSumGroups(ids, net) : [ids];
  return groups.flatMap((group) => settleGroup(group, net));
}
