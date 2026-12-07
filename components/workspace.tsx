"use client";
import { useEffect, useState, useRef } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Compass,
  Map,
  ReceiptText,
  Users,
  Wallet,
  ChartPie,
  Settings as Gear,
  Menu,
  ArrowRight,
  MapPin,
  CalendarDays,
  Activity,
  Route as RouteIcon,
} from "lucide-react";
import { analysis, dayIn, money, settlement, remaining } from "@/lib/money";
import { api, explain, ClientError } from "@/lib/client";
import { tabs } from "@/lib/navigation";
import type { Snapshot } from "@/lib/types";
import { Brand } from "./identity";
import { Button } from "./ui/button";
import { Expenses } from "./expenses";
import { WorkContext, type Tab, useWork } from "./workspace-context";
import { RouteTab } from "./route";
import { People, Settings } from "./people";
import { Analysis } from "./analysis";
import { pendingExpenses } from "@/lib/expense-preview";
const icons = [Compass, Map, ReceiptText, Users, Wallet, ChartPie, Gear];
export default function Workspace({ id }: { id: string }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <Board id={id} />
    </QueryClientProvider>
  );
}
function Board({ id }: { id: string }) {
  const qc = useQueryClient(),
    [tab, go] = useState<Tab>("Overview"),
    [msg, setMsg] = useState(""),
    [offline, setOffline] = useState(false),
    [more, setMore] = useState(false),
    [conflict, setConflict] = useState<{
      action: string;
      body: Record<string, unknown>;
      latest: Record<string, unknown>;
    }>();
  const snap = useQuery({
    queryKey: ["trip", id],
    networkMode: "always",
    queryFn: async () => {
      try {
        const s = await api<Snapshot>("trips/" + id, undefined, id);
        localStorage.setItem("ts:snapshot:" + id, JSON.stringify(s));
        setOffline(false);
        return s;
      } catch (e) {
        if (e instanceof ClientError && e.status === 401) {
          localStorage.removeItem("ts:snapshot:" + id);
          localStorage.removeItem("ts:recovery:" + id);
        }
        if (!navigator.onLine) {
          const cached = localStorage.getItem("ts:snapshot:" + id);
          if (cached) {
            setOffline(true);
            return JSON.parse(cached) as Snapshot;
          }
        }
        throw e;
      }
    },
  });
  const rev = useQuery({
    queryKey: ["revision", id],
    queryFn: () => api<number>("trips/" + id + "/revision", undefined, id),
    enabled: !!snap.data,
    refetchInterval: 4000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: "always",
    networkMode: "always",
  });
  useEffect(() => {
    if (
      rev.data !== undefined &&
      snap.data &&
      rev.data > snap.data.trip.revision
    )
      void qc.invalidateQueries({ queryKey: ["trip", id] });
    if (rev.error instanceof ClientError && rev.error.status === 401)
      void qc.invalidateQueries({ queryKey: ["trip", id] });
  }, [rev.data, rev.error, snap.data, id, qc]);
  useEffect(() => {
    if (!msg) return;
    const timer = setTimeout(() => setMsg(""), 6500);
    return () => clearTimeout(timer);
  }, [msg]);
  useEffect(() => {
    const change = () => setOffline(!navigator.onLine);
    change();
    window.addEventListener("offline", change);
    window.addEventListener("online", change);
    return () => {
      window.removeEventListener("offline", change);
      window.removeEventListener("online", change);
    };
  }, []);
  const lastRevision = useRef<number | null>(null);
  useEffect(() => {
    const data = snap.data;
    if (!data) return;
    if (
      lastRevision.current !== null &&
      data.trip.revision > lastRevision.current &&
      data.activity[0]
    )
      setMsg(data.activity[0].summary);
    lastRevision.current = data.trip.revision;
  }, [snap.data]);
  async function mutate(action: string, body: Record<string, unknown>) {
    const before = snap.data;
    try {
      if (before && action.startsWith("expenses")) {
        const expenses = await pendingExpenses(before, action, body);
        qc.setQueryData(["trip", id], { ...before, expenses });
      }
      await api("trips/" + id + "/" + action, body, id);
      await snap.refetch();
      setMsg("Changes saved");
      return true;
    } catch (e) {
      if (before && action.startsWith("expenses")) await snap.refetch();
      if (e instanceof ClientError && e.status === 409 && e.details) {
        setConflict({ action, body, latest: e.details });
        await snap.refetch();
      } else setMsg(explain(e));
      return false;
    }
  }
  if (snap.error)
    return (
      <main className="narrow">
        <Brand />
        <div className="panel">
          <h1>Trip unavailable</h1>
          <p>{explain(snap.error)}</p>
          <Button onClick={() => snap.refetch()}>Retry</Button>
        </div>
      </main>
    );
  if (!snap.data)
    return (
      <main className="narrow" role="status">
        <Brand />
        <div className="skeleton" />
        Loading trip…
      </main>
    );
  const s = snap.data,
    me = s.members.find((m) => m.id === s.me)!,
    admin = me.role === "admin",
    writable = !offline && !me.left_at && s.trip.status === "active",
    today = dayIn(s.trip.closed_at || new Date(), s.trip.timezone);
  function nav(t: Tab) {
    go(t);
    setMore(false);
  }
  return (
    <WorkContext.Provider
      value={{ s, admin, writable, today, mutate, go: nav }}
    >
      <div className="workspace">
        <aside>
          <Brand />
          <div className="side-nav">
            {tabs.map((t, i) => {
              const I = icons[i];
              return (
                <button
                  key={t}
                  aria-current={tab === t ? "page" : undefined}
                  onClick={() => nav(t)}
                >
                  <I size={19} />
                  {t}
                </button>
              );
            })}
          </div>
          <div className="profile">
            <span className="avatar">{me.name.slice(0, 1)}</span>
            <div>
              <b>{me.name}</b>
              <small>Trip {me.role}</small>
            </div>
          </div>
        </aside>
        <main className="board">
          <header className="board-head">
            <div>
              <div className="eyebrow">
                <Compass size={15} />
                Trip workspace
              </div>
              <h1>{s.trip.name}</h1>
              <p>
                <MapPin size={15} />
                {s.trip.origin_name} → {s.trip.destination_name}
              </p>
            </div>
            <span className="status">
              {s.trip.status === "closed" ? "Trip closed" : "Active trip"}
            </span>
          </header>
          {offline && <p role="status">Offline – showing last synced data</p>}
          {tab === "Overview" ? (
            <Overview />
          ) : tab === "Analysis" ? (
            <Analysis />
          ) : tab === "People" ? (
            <People />
          ) : tab === "Settings" ? (
            <Settings />
          ) : tab === "Route" ? (
            <RouteTab />
          ) : tab === "Expenses" ? (
            <Expenses />
          ) : tab === "Balances" ? (
            <Balances />
          ) : (
            <section className="panel">
              <h2>{tab}</h2>
            </section>
          )}
        </main>
        <nav className="mobile-nav" aria-label="Trip navigation">
          {tabs.slice(0, 4).map((t, i) => {
            const I = icons[i];
            return (
              <button
                key={t}
                onClick={() => nav(t)}
                aria-current={tab === t ? "page" : undefined}
              >
                <I size={19} />
                {t}
              </button>
            );
          })}
          <button onClick={() => setMore(!more)}>
            <Menu size={19} />
            More
          </button>
        </nav>
        {more && (
          <div className="more-menu">
            {tabs.slice(4).map((t) => (
              <Button key={t} variant="secondary" onClick={() => nav(t)}>
                {t}
              </Button>
            ))}
          </div>
        )}
        {msg && (
          <div className="toast" role="status">
            {msg}
          </div>
        )}
        {conflict && (
          <div className="overlay conflict">
            <section className="sheet" role="dialog">
              <h2>Someone else changed this</h2>
              <p>Review the current version before applying your draft.</p>
              <pre>{JSON.stringify(conflict.latest, null, 2)}</pre>
              <div className="actions">
                <Button
                  variant="secondary"
                  onClick={() => setConflict(undefined)}
                >
                  Keep reviewing
                </Button>
                <Button
                  onClick={async () => {
                    const c = conflict;
                    setConflict(undefined);
                    await mutate(c.action, {
                      ...c.body,
                      expected_version:
                        c.latest.version ?? c.body.expected_version,
                    });
                  }}
                >
                  Apply my change anyway
                </Button>
              </div>
            </section>
          </div>
        )}
      </div>
    </WorkContext.Provider>
  );
}
function Overview() {
  const { s, today, go } = useWork();
  const a = analysis(
      s.members.map((m) => m.id),
      s.expenses,
      today,
      s.trip.start_date,
      s.trip.end_date,
    ),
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
          <strong>
            {money(remaining(a.net, s.payments)[s.me], s.trip.base_currency)}
          </strong>
          <span>
            {remaining(a.net, s.payments)[s.me] < 0n
              ? "You owe the group"
              : remaining(a.net, s.payments)[s.me] > 0n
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
      <Balances compact />
    </>
  );
}
export function Balances({ compact = false }: { compact?: boolean }) {
  const { s, today } = useWork(),
    a = analysis(
      s.members.map((m) => m.id),
      s.expenses,
      today,
      s.trip.start_date,
      s.trip.end_date,
    ),
    net = remaining(a.net, s.payments),
    plan = settlement(net);
  return (
    <section className="panel">
      <h2>Group balances</h2>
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
      {!compact && (
        <>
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
        </>
      )}
    </section>
  );
}
