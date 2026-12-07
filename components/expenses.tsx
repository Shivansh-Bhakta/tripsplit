"use client";
import { useState, useEffect, useRef } from "react";
import { Plus, ReceiptText, Pencil, Trash2, Search, X } from "lucide-react";
import {
  categories,
  eligible,
  decimal,
  minor,
  money,
  equalSplit,
} from "@/lib/money";
import type { Expense } from "@/lib/types";
import { useWork } from "./workspace-context";
import { Button } from "./ui/button";
export function Expenses() {
  const { s, writable, admin, today, mutate } = useWork(),
    [form, setForm] = useState<Expense | "new" | null>(null),
    [query, search] = useState(""),
    [category, filter] = useState(""),
    [person, filterPerson] = useState(""),
    [undo, setUndo] = useState<Expense | null>(null);
  useEffect(() => {
    if (undo) {
      const timer = setTimeout(() => setUndo(null), 10000);
      return () => clearTimeout(timer);
    }
  }, [undo]);
  const rows = s.expenses.filter(
    (e) =>
      !e.deleted_at &&
      e.title.toLowerCase().includes(query.toLowerCase()) &&
      (!category || e.category === category) &&
      (!person ||
        e.payer_id === person ||
        e.shares.some((p) => p.member_id === person)),
  );
  return (
    <>
      <div className="section-head">
        <h2>Expenses</h2>
        {writable && (
          <Button onClick={() => setForm("new")}>
            <Plus />
            Add expense
          </Button>
        )}
      </div>
      <div className="filters">
        <label>
          <Search size={16} />
          <input
            aria-label="Search expenses"
            placeholder="Search expenses"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter category"
          value={category}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Filter person"
          value={person}
          onChange={(e) => filterPerson(e.target.value)}
        >
          <option value="">All people</option>
          {s.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>
      {rows.length === 0 && (
        <div className="empty">
          <ReceiptText />
          <h3>No expenses here yet</h3>
          <p>Add a shared cost or change the filters.</p>
        </div>
      )}
      {rows.map((e, i) => (
        <div key={e.id}>
          {rows[i - 1]?.expense_date !== e.expense_date && (
            <h3 className="date">{e.expense_date}</h3>
          )}
          <div className="row panel">
            <ReceiptText />
            <div className="grow">
              <strong>{e.title}</strong>
              <small>
                {s.members.find((m) => m.id === e.payer_id)?.name} paid · split
                among {e.shares.length} · {e.category}
              </small>
              {e.is_fixed_cost && <span className="chip">Fixed</span>}
              {e.expense_date > today && <span className="chip">Planned</span>}
              {e.shares.some((x) => x.admin_override) && (
                <span className="chip">Included by admin</span>
              )}
            </div>
            <b>{money(e.amount_minor, s.trip.base_currency)}</b>
            {writable && (admin || s.me === e.created_by) && (
              <>
                <button
                  aria-label={"Edit " + e.title}
                  onClick={() => setForm(e)}
                >
                  <Pencil size={17} />
                </button>
                <button
                  aria-label={"Delete " + e.title}
                  onClick={async () => {
                    if (
                      await mutate("expenses/delete", {
                        id: e.id,
                        expected_version: e.version,
                      })
                    )
                      setUndo(e);
                  }}
                >
                  <Trash2 size={17} />
                </button>
              </>
            )}
          </div>
        </div>
      ))}
      {undo && (
        <Button
          onClick={async () => {
            await mutate("expenses/undo", {
              id: undo.id,
              expected_version: undo.version + 1,
            });
            setUndo(null);
          }}
        >
          Undo delete
        </Button>
      )}
      {form && (
        <ExpenseForm
          existing={form === "new" ? undefined : form}
          close={() => setForm(null)}
        />
      )}
    </>
  );
}
function ExpenseForm({
  existing: e,
  close,
}: {
  existing?: Expense;
  close: () => void;
}) {
  const { s, admin, today, mutate } = useWork(),
    cur = s.trip.base_currency,
    zone = s.trip.timezone;
  const [id] = useState(() => e?.id || crypto.randomUUID()),
    [date, setDate] = useState(
      e?.expense_date || [s.trip.start_date, today, s.trip.end_date].sort()[1],
    ),
    [amount, setAmount] = useState(
      e ? decimal(BigInt(e.amount_minor), cur) : "",
    ),
    [type, setType] = useState(e?.split_type || "equal"),
    [selected, select] = useState<string[]>(
      e?.shares.map((x) => x.member_id) ||
        s.members.filter((m) => eligible(m, date, zone)).map((m) => m.id),
    ),
    [exact, setExact] = useState<Record<string, string>>(
      Object.fromEntries(
        e?.shares.map((x) => [
          x.member_id,
          decimal(BigInt(x.share_minor), cur),
        ]) || [],
      ),
    ),
    [preview, setPreview] = useState<Record<string, bigint>>({}),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  const known = useRef(new Set(s.members.map((m) => m.id)));
  useEffect(() => {
    const joined = s.members.filter(
      (m) => !known.current.has(m.id) && eligible(m, date, zone),
    );
    known.current = new Set(s.members.map((m) => m.id));
    if (!e && joined.length)
      select((previous) => [
        ...new Set([...previous, ...joined.map((m) => m.id)]),
      ]);
  }, [s.members, date, zone, e]);
  let left = 0n;
  try {
    left =
      minor(amount || "0", cur) -
      selected.reduce((a, id) => a + minor(exact[id] || "0", cur), 0n);
  } catch {}
  useEffect(() => {
    let live = true;
    async function compute() {
      try {
        const v = await equalSplit(id, minor(amount, cur), selected);
        if (live) setPreview(v);
      } catch {
        if (live) setPreview({});
      }
    }
    compute();
    return () => {
      live = false;
    };
  }, [amount, cur, id, selected]);
  return (
    <div className="overlay">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="expense-heading"
        className="sheet"
      >
        <div className="section-head">
          <h2 id="expense-heading">{e ? "Edit expense" : "Add expense"}</h2>
          <button onClick={close} aria-label="Close expense form">
            <X />
          </button>
        </div>
        <form
          onSubmit={async (ev) => {
            ev.preventDefault();
            const d = Object.fromEntries(new FormData(ev.currentTarget));
            setBusy(true);
            setErr("");
            const ok = await mutate("expenses", {
              ...d,
              id,
              expected_version: e?.version || 0,
              amount,
              expense_date: date,
              split_type: type,
              is_fixed_cost: d.fixed === "on",
              receipt_url: d.receipt_url || null,
              participants: selected.map((id) => ({
                id,
                amount: exact[id],
                override:
                  admin &&
                  !eligible(s.members.find((m) => m.id === id)!, date, zone),
              })),
            });
            setBusy(false);
            if (ok) close();
            else setErr("Expense was not saved. Review the message and retry.");
          }}
        >
          <label>
            Amount ({cur})
            <input
              required
              inputMode="decimal"
              placeholder="0.00"
              className="amount"
              value={amount}
              onChange={(ev) => setAmount(ev.target.value)}
            />
          </label>
          <label>
            Title
            <input
              name="title"
              required
              maxLength={120}
              defaultValue={e?.title}
              placeholder="Dinner in Jaipur"
            />
          </label>
          <div className="pair">
            <label>
              Category
              <select name="category" defaultValue={e?.category || "food"}>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Date
              <input
                type="date"
                required
                value={date}
                min={s.trip.start_date}
                max={s.trip.end_date}
                onChange={(ev) => {
                  setDate(ev.target.value);
                  select(
                    s.members
                      .filter((m) => eligible(m, ev.target.value, zone))
                      .map((m) => m.id),
                  );
                }}
              />
            </label>
          </div>
          <label>
            Paid by
            <select name="payer_id" defaultValue={e?.payer_id || s.me}>
              {s.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Split type
            <select
              value={type}
              onChange={(ev) => setType(ev.target.value as typeof type)}
            >
              <option value="equal">Equal split</option>
              <option value="exact">Exact amounts</option>
            </select>
          </label>
          <fieldset>
            <legend>Participants</legend>
            {s.members.map((m) => {
              const ok = eligible(m, date, zone),
                on = selected.includes(m.id);
              return (
                <div key={m.id} className="member-line">
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!ok && !admin}
                      onChange={() =>
                        select(
                          on
                            ? selected.filter((v) => v !== m.id)
                            : [...selected, m.id],
                        )
                      }
                    />
                    {m.name}{" "}
                    {!ok && (
                      <small>
                        {admin ? "Include anyway · " : ""}Outside trip dates
                      </small>
                    )}
                  </label>
                  {on &&
                    (type === "exact" ? (
                      <input
                        aria-label={"Share for " + m.name}
                        inputMode="decimal"
                        value={exact[m.id] || ""}
                        onChange={(ev) =>
                          setExact({ ...exact, [m.id]: ev.target.value })
                        }
                      />
                    ) : (
                      <span>{money(preview[m.id] || 0n, cur)}</span>
                    ))}
                </div>
              );
            })}
          </fieldset>
          {type === "exact" && (
            <div className="row">
              <span>Remaining {money(left, cur)}</span>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  const last = selected.at(-1);
                  if (last) {
                    try {
                      const x = minor(exact[last] || "0", cur) + left;
                      if (x >= 0n)
                        setExact({ ...exact, [last]: decimal(x, cur) });
                    } catch {}
                  }
                }}
              >
                Fill remainder
              </Button>
            </div>
          )}
          <label className="check">
            <input
              type="checkbox"
              name="fixed"
              defaultChecked={e?.is_fixed_cost}
            />
            Fixed / pre-booked cost
          </label>
          <details>
            <summary>Notes and receipt</summary>
            <label>
              Notes
              <textarea name="notes" defaultValue={e?.notes} />
            </label>
            <label>
              Receipt URL
              <input
                name="receipt_url"
                type="url"
                defaultValue={e?.receipt_url || ""}
              />
            </label>
          </details>
          {err && <p role="alert">{err}</p>}
          <Button disabled={busy || !selected.length}>
            {busy ? "Saving…" : "Save expense"}
          </Button>
        </form>
      </section>
    </div>
  );
}
