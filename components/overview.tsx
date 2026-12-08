"use client";
import {
  CalendarDays,
  Wallet,
  ReceiptText,
  Route as RouteIcon,
  ArrowRight,
  Activity,
} from "lucide-react";
import { tripAnalysis, money, remaining, settlement } from "@/lib/money";
import { useWork } from "./workspace-context";
export function Overview() {
  const { s, today, go } = useWork();
  const a = tripAnalysis(s, today),
    day = Math.max(
      1,
      Math.min(
        a.days,
        1 +
          Math.floor(
            (Date.parse(today) - Date.parse(s.trip.start_date)) / 86400000,
          ),
      ),
    );
  const net = remaining(a.net, s.payments);
  const myBalance = net[s.me];
  return (
    <>
      <div className="section-head">
        <h2>Trip overview</h2>
        <span className="chip">
          <CalendarDays size={15} /> Day {day} of {a.days}
        </span>
      </div>
      <div className="stats">
        <article className="stat dominant">
          <Wallet />
          <small>My balance</small>
          <strong>{money(myBalance, s.trip.base_currency)}</strong>
          <span>
            {myBalance < 0n
              ? "You owe the group"
              : myBalance > 0n
                ? "Owed to you"
                : "All square"}
          </span>
        </article>
        <article className="stat">
          <ReceiptText />
          <small>Group spend</small>
          <strong>{money(a.total, s.trip.base_currency)}</strong>
          <span>{s.expenses.filter((e) => !e.deleted_at).length} expenses</span>
        </article>
        <article className="stat">
          <RouteIcon />
          <small>Itinerary</small>
          <strong>{s.stops.length} stops</strong>
          <span>{s.members.length} travellers</span>
        </article>
      </div>
      <div className="two-cols">
        <section className="panel">
          <div className="section-head">
            <h2>Your route</h2>
            <button aria-label="Open route" onClick={() => go("Route")}>
              <ArrowRight />
            </button>
          </div>
          {s.stops.map((p) => (
            <div className="mini-stop" key={p.id}>
              <i />
              <div>
                <b>{p.name}</b>
                <small>{p.mode_to_next || p.kind}</small>
              </div>
            </div>
          ))}
        </section>
        <section className="panel">
          <div className="section-head">
            <h2>Latest activity</h2>
            <Activity size={18} />
          </div>
          {s.activity.slice(0, 6).map((l) => (
            <div key={l.id} className="feed">
              <i />
              <div>
                {l.summary}
                <small>{new Date(l.created_at).toLocaleString()}</small>
              </div>
            </div>
          ))}
        </section>
      </div>
      <section className="panel">
        <h2>Group balances</h2>
        <BalanceRows net={net} />
      </section>
    </>
  );
}
export function Balances() {
  const { s, today } = useWork();
  const totals = tripAnalysis(s, today);
  const net = remaining(totals.net, s.payments);
  const plan = settlement(net);
  return (
    <section className="panel">
      <h2>Group balances</h2>
      <BalanceRows net={net} />
      <h3>Suggested settle-up</h3>
      {plan.length ? (
        plan.map((p) => (
          <p key={p.from + p.to}>
            {s.members.find((m) => m.id === p.from)?.name} →{" "}
            {s.members.find((m) => m.id === p.to)?.name} ·{" "}
            {money(p.amount, s.trip.base_currency)}
          </p>
        ))
      ) : (
        <p>Everyone is settled.</p>
      )}
    </section>
  );
}
function BalanceRows({ net }: { net: Record<string, bigint> }) {
  const { s } = useWork();
  return (
    <>
      {" "}
      {s.members.map((m) => (
        <div className="ledger" key={m.id}>
          <b>
            {m.name} {s.me === m.id && <small>(you)</small>}
          </b>
          <span>
            {net[m.id] < 0n ? "Owes" : net[m.id] > 0n ? "Is owed" : "Settled"}{" "}
            {money(
              net[m.id] < 0n ? -net[m.id] : net[m.id],
              s.trip.base_currency,
            )}
          </span>
        </div>
      ))}
    </>
  );
}
