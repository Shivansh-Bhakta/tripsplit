import { randomUUID } from "node:crypto";
import { dayIn, equalSplit } from "../money";
import { secret, hash, rpc, joinCode } from "./db";
import type { Identity } from "./identity";
export async function demo() {
  const today = dayIn(new Date(), "Asia/Kolkata"),
    day = (offset: number) =>
      new Date(Date.parse(today) + offset * 86400000)
        .toISOString()
        .slice(0, 10),
    ids = Array.from({ length: 4 }, () => randomUUID()),
    recoverySecret = secret(),
    sessionToken = secret();
  const p = {
      name: "Rajasthan Trip",
      origin: "Delhi",
      destination: "Udaipur",
      yourName: "Aman",
      admin_id: ids[0],
      start: day(-3),
      end: day(2),
      timezone: "Asia/Kolkata",
      currency: "INR",
    },
    people = ["Riya", "Karan", "Neha"].map((name, i) => ({
      name,
      id: ids[i + 1],
      hash: hash(secret()),
      day: i === 2 ? today : p.start,
    }));
  const route = [
    ["Delhi", 28.614, 77.209, "train"],
    ["Jaipur", 26.912, 75.787, "car"],
    ["Ajmer", 26.45, 74.64, "car"],
    ["Pushkar", 26.49, 74.55, "bus"],
    ["Udaipur", 24.585, 73.713, null],
  ].map(([name, lat, lng, mode], i) => ({
    name,
    lat,
    lng,
    mode,
    pos: i * 1024,
    kind: i === 0 ? "origin" : i === 4 ? "destination" : "stop",
  }));
  const fixtures: [
    string,
    number,
    string,
    number,
    string[],
    number,
    boolean,
  ][] = [
    ["Jaipur hotel", 900000, "stay", 0, ids.slice(0, 3), -3, true],
    ["Dinner in Jaipur", 240000, "food", 1, ids.slice(0, 3), -2, false],
    ["Scooter rental", 120000, "transport", 2, ids, 0, false],
    ["Palace entry ticket", 20000, "activities", 0, [ids[0]], -1, false],
    ["Postcards", 10000, "shopping", 1, [ids[1]], 0, false],
  ];
  const costs = await Promise.all(
    fixtures.map(
      async ([title, amount, category, payer, participants, d, fixed]) => {
        const id = randomUUID(),
          values = await equalSplit(id, BigInt(amount), participants);
        return {
          id,
          title,
          amount_minor: String(amount),
          category,
          expense_date: day(d),
          payer_id: ids[payer],
          split_type: "equal",
          is_fixed_cost: fixed,
          notes: "",
          shares: Object.entries(values).map(([member_id, n]) => ({
            member_id,
            share_minor: String(n),
            admin_override: false,
          })),
        };
      },
    ),
  );
  const result = await rpc<Pick<Identity, "tripId" | "memberId" | "code">>(
    "ts_demo",
    {
      p,
      r: hash(recoverySecret),
      h: hash(sessionToken),
      c: joinCode(),
      people,
      route,
      costs,
    },
  );
  return { ...result, recoverySecret, sessionToken };
}
