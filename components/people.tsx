"use client";
import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import Image from "next/image";
import QRCode from "qrcode";
import { KeyRound, Users, UserPlus } from "lucide-react";
import { useWork } from "./workspace-context";
import { Button } from "./ui/button";
import { Share, RecoveryCard } from "./identity";
import { api, explain, remember, recoveryLink } from "@/lib/client";
import type { Identity } from "@/lib/server/identity";
import { categories, decimal } from "@/lib/money";
export function Invite() {
  const { s } = useWork(),
    url = location.origin + "/join/" + s.trip.join_code,
    [qr, set] = useState("");
  useEffect(() => {
    QRCode.toDataURL(url, { width: 144, margin: 1 })
      .then(set)
      .catch(() => {});
  }, [url]);
  return (
    <section className="panel">
      <h2>Invite travellers</h2>
      <div className="invite">
        <div className="grow">
          <div className="code">{s.trip.join_code}</div>
          <p>Invite someone to join as a new member.</p>
          <Share value={url} label="Shared invite" />
        </div>
        {qr && (
          <Image
            unoptimized
            alt="Trip invite QR code"
            width="120"
            height="120"
            src={qr}
          />
        )}
      </div>
    </section>
  );
}
export function People() {
  const { s, admin, writable, mutate } = useWork(),
    [issued, setIssued] = useState(""),
    [msg, setMsg] = useState("");
  const id = s.trip.id;
  const queryClient = useQueryClient();
  async function issue(target: string) {
    try {
      const v = await api<{ recoverySecret: string }>(
        "trips/" + id + "/recovery",
        { memberId: target },
        id,
      );
      setIssued(v.recoverySecret);
      await mutateRefresh();
    } catch (e) {
      setMsg(explain(e));
    }
  }
  async function mutateRefresh() {
    await queryClient.invalidateQueries({ queryKey: ["trip", id] });
  }
  return (
    <>
      <div className="section-head">
        <h2>People</h2>
        <span className="chip">
          <Users size={16} />
          {s.members.length} travellers
        </span>
      </div>
      <Invite />
      {s.members.map((m) => (
        <section className="panel" key={m.id}>
          <div className="row">
            <span className="avatar">{m.name.slice(0, 1)}</span>
            <div className="grow">
              <h3>
                {m.name}
                {m.id === s.me ? " (you)" : ""}
              </h3>
              <small>
                Joined{" "}
                {formatInTimeZone(m.joined_at, s.trip.timezone, "dd MMM yyyy")}
              </small>
            </div>
            <span className="chip">
              {m.role} · {m.left_at ? "Left" : "Active"}
            </span>
          </div>
          {s.trip.status === "closed" &&
            admin &&
            !s.members.find((person) => person.id === s.me)?.left_at &&
            m.id !== s.me && (
              <Button
                variant="secondary"
                onClick={() => {
                  if (
                    confirm(
                      "Invalidate this member’s old link and sign out all their devices?",
                    )
                  )
                    void issue(m.id);
                }}
              >
                Reissue recovery link
              </Button>
            )}
          {writable && (admin || m.id === s.me) && (
            <details>
              <summary>Manage membership</summary>
              <form
                onSubmit={(ev) => {
                  ev.preventDefault();
                  const f = new FormData(ev.currentTarget),
                    op = String(f.get("op")),
                    day = String(f.get("date") || "");
                  if (op === "reissue") {
                    if (
                      confirm(
                        "Invalidate this member’s old link and sign out all their devices?",
                      )
                    )
                      void issue(m.id);
                    return;
                  }
                  void mutate("manage/" + op, {
                    id: m.id,
                    at: day
                      ? fromZonedTime(
                          day + "T12:00:00",
                          s.trip.timezone,
                        ).toISOString()
                      : undefined,
                  });
                }}
              >
                <div className="pair">
                  <label>
                    Action
                    <select name="op">
                      {!m.left_at && (
                        <option value="leave">Mark as left</option>
                      )}
                      {admin && m.left_at && (
                        <option value="rejoin">Mark rejoined</option>
                      )}
                      {admin && <option value="dates">Edit join date</option>}
                      {admin && m.role !== "admin" && (
                        <option value="promote">Promote to admin</option>
                      )}
                      {admin && m.id !== s.me && (
                        <option value="reissue">Reissue recovery link</option>
                      )}
                    </select>
                  </label>
                  <label>
                    Effective date
                    <input name="date" type="date" />
                  </label>
                </div>
                <Button variant="secondary">Apply action</Button>
              </form>
            </details>
          )}
        </section>
      ))}
      {writable && admin && (
        <section className="panel">
          <h3>Add a member</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const v = await api<{ recoverySecret: string }>(
                  "trips/" + id + "/manage/add",
                  { name: new FormData(e.currentTarget).get("name") },
                  id,
                );
                setIssued(v.recoverySecret);
                await mutateRefresh();
              } catch (err) {
                setMsg(explain(err));
              }
            }}
          >
            <label>
              Member name
              <input required name="name" maxLength={90} />
            </label>
            <Button>
              <UserPlus size={16} />
              Add member
            </Button>
          </form>
        </section>
      )}
      {issued && (
        <div className="overlay">
          <div className="sheet">
            <h2>Member recovery link</h2>
            <p>
              Share privately with this member. This link grants access as them.
            </p>
            <Share
              value={recoveryLink(issued)}
              label="New private member link"
            />
            <Button onClick={() => setIssued("")}>Done</Button>
          </div>
        </div>
      )}
      {msg && <p role="alert">{msg}</p>}
    </>
  );
}
export function Settings() {
  const { s, admin, writable, mutate, go } = useWork(),
    t = s.trip,
    id = t.id,
    me = s.members.find((m) => m.id === s.me)!,
    [view, setView] = useState(false),
    [issued, setIssued] = useState(""),
    [msg, setMsg] = useState(""),
    [confirmClose, setConfirm] = useState(false);
  const stored = localStorage.getItem("ts:recovery:" + id);
  return (
    <>
      <h2>Settings</h2>
      <section className="panel">
        <div className="row">
          <KeyRound />
          <h3>Private recovery link</h3>
        </div>
        <p>
          Save this link. It is the only way to get back in on a new device.
        </p>
        <div className="actions">
          {stored && (
            <Button variant="secondary" onClick={() => setView(!view)}>
              {view ? "Hide link" : "View recovery link"}
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={async () => {
              if (
                !confirm("Replace your link and sign out every other device?")
              )
                return;
              try {
                const v = await api<Identity>(
                  "trips/" + id + "/recovery",
                  { memberId: s.me },
                  id,
                );
                remember(v);
                setView(false);
                setIssued(v.recoverySecret!);
              } catch (e) {
                setMsg(explain(e));
              }
            }}
          >
            Regenerate recovery link
          </Button>
        </div>
        {view && stored && (
          <Share label="Private recovery link" value={recoveryLink(stored)} />
        )}
      </section>
      {issued && (
        <div className="overlay">
          <div className="sheet">
            <RecoveryCard secret={issued} onDone={() => setIssued("")} />
          </div>
        </div>
      )}
      {writable && (
        <section className="panel">
          <h3>Payment details</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void mutate("manage/profile", {
                id: s.me,
                upi: new FormData(e.currentTarget).get("upi"),
              });
            }}
          >
            <label>
              My UPI ID
              <input name="upi" defaultValue={me.upi_id || ""} />
            </label>
            <Button variant="secondary">Save UPI ID</Button>
          </form>
        </section>
      )}
      {admin && writable && (
        <section className="panel">
          <h3>Trip details</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = Object.fromEntries(new FormData(e.currentTarget));
              void mutate("manage/settings", {
                ...f,
                currency: f.currency || t.base_currency,
                categoryBudgets: Object.fromEntries(
                  categories.map((c) => [c, f[c]]),
                ),
              });
            }}
          >
            <label>
              Trip name
              <input name="name" required defaultValue={t.name} />
            </label>
            <div className="pair">
              <label>
                Start date
                <input
                  name="start"
                  type="date"
                  required
                  defaultValue={t.start_date}
                />
              </label>
              <label>
                End date
                <input
                  name="end"
                  type="date"
                  required
                  defaultValue={t.end_date}
                />
              </label>
            </div>
            <label>
              Currency
              <select
                name="currency"
                defaultValue={t.base_currency}
                disabled={s.expenses.length > 0}
              >
                {[
                  "INR",
                  "USD",
                  "EUR",
                  "GBP",
                  "JPY",
                  "KWD",
                  "AUD",
                  "CAD",
                  "CHF",
                  "SGD",
                  "AED",
                ].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Trip budget
              <input
                name="budget"
                inputMode="decimal"
                defaultValue={
                  t.budget_minor
                    ? decimal(BigInt(t.budget_minor), t.base_currency)
                    : ""
                }
              />
            </label>
            <details>
              <summary>Category budgets</summary>
              {categories.map((c) => (
                <label key={c}>
                  {c}
                  <input
                    name={c}
                    inputMode="decimal"
                    defaultValue={
                      t.category_budgets[c]
                        ? decimal(
                            BigInt(t.category_budgets[c]),
                            t.base_currency,
                          )
                        : ""
                    }
                  />
                </label>
              ))}
            </details>
            <Button>Save settings</Button>
          </form>
        </section>
      )}
      {admin && !me.left_at && (
        <section className="panel">
          <h3>Trip status</h3>
          <p>
            {t.status === "active"
              ? "Closing freezes the route, expenses, and member list. You can still record settlement payments or reopen the trip."
              : "Reopen to make changes to the trip."}
          </p>
          <Button variant="secondary" onClick={() => setConfirm(true)}>
            {t.status === "active" ? "Close trip" : "Reopen trip"}
          </Button>
        </section>
      )}
      {confirmClose && (
        <div className="overlay">
          <section className="sheet" role="dialog">
            <h2>
              {t.status === "active" ? "Close this trip?" : "Reopen this trip?"}
            </h2>
            <p>
              {t.status === "active"
                ? "The group can review its final analysis and record payments. Editing resumes if an admin reopens the trip."
                : "Members will be able to edit again."}
            </p>
            <div className="actions">
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                Cancel
              </Button>
              <Button
                onClick={async () => {
                  if (
                    await mutate(
                      "manage/" + (t.status === "active" ? "close" : "reopen"),
                      {},
                    )
                  ) {
                    setConfirm(false);
                    go("Analysis");
                  }
                }}
              >
                Confirm {t.status === "active" ? "close" : "reopen"}
              </Button>
            </div>
          </section>
        </div>
      )}
      {msg && <p role="alert">{msg}</p>}
    </>
  );
}
