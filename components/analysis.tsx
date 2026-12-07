"use client";
import { useState } from "react";
import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Download, Printer, ArrowRight, Wallet } from "lucide-react";
import {
  analysis,
  dayIn,
  decimal,
  minor,
  money,
  remaining,
  settlement,
} from "@/lib/money";
import { useWork } from "./workspace-context";
import { Button } from "./ui/button";
import { Share } from "./identity";
const colors = [
  "#363182",
  "#e88642",
  "#e4bb57",
  "#508a86",
  "#9875ac",
  "#8397a4",
];
export function Analysis() {
  const { s, today, admin, mutate } = useWork(),
    t = s.trip,
    cur = t.base_currency,
    a = analysis(
      s.members.map((m) => m.id),
      s.expenses,
      t.closed_at ? dayIn(t.closed_at, t.timezone) : today,
      t.start_date,
      t.end_date,
    ),
    plan = settlement(remaining(a.net, s.payments)),
    name = (id: string) => s.members.find((m) => m.id === id)!.name,
    [err, setErr] = useState("");
  const cats = Object.entries(a.byCategory).map(([name, v], i) => ({
      name,
      value: Number(decimal(v, cur)),
      text: money(v, cur),
      color: colors[i],
    })),
    days = Object.entries(a.daily)
      .sort()
      .map(([d, v]) => ({ day: d.slice(5), value: Number(decimal(v, cur)) }));
  const budgetPercent = t.budget_minor
    ? Number((a.total * 100n) / (BigInt(t.budget_minor) || 1n))
    : 0;
  const lines = plan.map(
      (p) => name(p.from) + " → " + name(p.to) + " · " + money(p.amount, cur),
    ),
    me = s.members.find((m) => m.id === s.me)!;
  function csv() {
    const quote = (v: string) =>
      '"' + (/^[=+@\-\t\r]/.test(v) ? "'" : "") + v.replaceAll('"', '""') + '"';
    const data = [
      ["Member", "Paid (" + cur + ")", "Consumed", "Net"],
      ...s.members.map((m) => [
        m.name,
        decimal(a.paid[m.id], cur),
        decimal(a.used[m.id], cur),
        decimal(a.net[m.id], cur),
      ]),
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([data.map((row) => row.map(quote).join(",")).join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    link.download = "tripsplit-analysis.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <>
      <div className="section-head">
        <h2>{t.status === "closed" ? "Final analysis" : "Live analysis"}</h2>
        <div className="actions">
          <Button variant="secondary" onClick={csv}>
            <Download size={16} />
            CSV
          </Button>
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer size={16} />
            Print
          </Button>
        </div>
      </div>
      <div className="stats">
        {[
          [a.total, "Total trip cost"],
          [a.perDay, "Average per day"],
          [a.perPersonDay, "Per person per day"],
        ].map(([v, label], i) => (
          <div
            key={String(label)}
            className={"stat " + (i === 0 ? "dominant" : "")}
          >
            <Wallet size={19} />
            <small>{String(label)}</small>
            <strong>{money(v as bigint, cur)}</strong>
          </div>
        ))}
      </div>
      <div className="two-cols">
        <section className="panel">
          <h2>By category</h2>
          <ResponsiveContainer width="100%" height={190}>
            <PieChart>
              <Pie
                data={cats}
                dataKey="value"
                nameKey="name"
                innerRadius={44}
                outerRadius={75}
                isAnimationActive={false}
              >
                {cats.map((c) => (
                  <Cell key={c.name} fill={c.color} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          {cats.map((c) => (
            <div className="ledger" key={c.name}>
              <span>{c.name}</span>
              <b>{c.text}</b>
            </div>
          ))}
        </section>
        <section className="panel">
          <h2>Daily spending</h2>
          <ResponsiveContainer width="100%" height={245}>
            <BarChart data={days}>
              <XAxis dataKey="day" tick={{ fontSize: 11 }} />
              <YAxis width={45} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar
                dataKey="value"
                fill={colors[0]}
                radius={[5, 5, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
          <p>
            Actual {money(a.total - a.planned, cur)} · Planned fixed costs{" "}
            {money(a.planned, cur)}
          </p>
          {t.budget_minor && (
            <>
              <p>Budget {money(t.budget_minor, cur)}</p>
              <progress max={100} value={budgetPercent} />
            </>
          )}
          {Object.entries(t.category_budgets).map(([c, b]) => (
            <p key={c}>
              {c} · {money(a.byCategory[c], cur)} of {money(b, cur)}
            </p>
          ))}
        </section>
      </div>
      <section className="panel">
        <h2>Paid vs consumed</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {["Member", "Paid", "Consumed", "Net"].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.members.map((m) => (
                <tr key={m.id}>
                  <th>{m.name}</th>
                  {[a.paid[m.id], a.used[m.id], a.net[m.id]].map((x, i) => (
                    <td key={i}>{money(x, cur)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <h2>Settlement plan</h2>
        {plan.length === 0 && <p>Everyone is settled.</p>}
        {plan.map((p) => {
          const receiver = s.members.find((m) => m.id === p.to)!;
          return (
            <div className="transfer" key={p.from + p.to}>
              <div className="row">
                <b>{name(p.from)}</b>
                <ArrowRight size={16} />
                <b>{receiver.name}</b>
                <strong>{money(p.amount, cur)}</strong>
              </div>
              {!me.left_at && (admin || s.me === p.from) && (
                <form
                  className="actions"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const amount = String(
                        minor(
                          String(new FormData(e.currentTarget).get("amount")),
                          cur,
                        ),
                      );
                      setErr("");
                      await mutate("payments", {
                        from: p.from,
                        to: p.to,
                        amount,
                        revision: t.revision,
                      });
                    } catch {
                      setErr("Check the payment amount.");
                    }
                  }}
                >
                  <input
                    key={String(p.amount)}
                    aria-label={"Payment from " + name(p.from)}
                    inputMode="decimal"
                    name="amount"
                    defaultValue={decimal(p.amount, cur)}
                  />
                  <Button variant="secondary">Mark paid</Button>
                </form>
              )}
              {cur === "INR" && receiver.upi_id && (
                <a
                  className="textlink"
                  href={
                    "upi://pay?" +
                    new URLSearchParams({
                      pa: receiver.upi_id,
                      pn: receiver.name,
                      am: decimal(p.amount, cur),
                      cu: cur,
                    })
                  }
                >
                  Pay with UPI
                </a>
              )}
            </div>
          );
        })}
        {err && <p role="alert">{err}</p>}
        {s.payments.map((p) => (
          <small key={p.id}>
            Paid · {name(p.from_member)} → {name(p.to_member)} ·{" "}
            {money(p.amount_minor, cur)}
          </small>
        ))}
        {lines.length > 0 && (
          <a
            className="button secondary"
            target="_blank"
            rel="noreferrer"
            href={
              "https://wa.me/?text=" +
              encodeURIComponent(t.name + "\n" + lines.join("\n"))
            }
          >
            Share settlement
          </a>
        )}
      </section>
      {t.status === "closed" && (
        <section className="panel">
          <h3>Read-only settlement link</h3>
          <Share
            label="Public settlement report"
            value={location.origin + "/report/" + t.report_key}
          />
        </section>
      )}
    </>
  );
}
