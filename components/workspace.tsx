"use client";
import { Sheet } from "./ui/sheet";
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
  MapPin,
} from "lucide-react";
import { dayIn } from "@/lib/money";
import { api, explain, ClientError } from "@/lib/client";
import { tabs } from "@/lib/navigation";
import type { Snapshot } from "@/lib/types";
import { Brand } from "./identity";
import { Button } from "./ui/button";
import { Expenses } from "./expenses";
import { WorkContext, type Tab } from "./workspace-context";
import { RouteTab } from "./route";
import { People, Settings } from "./people";
import { Analysis } from "./analysis";
import { pendingExpenses } from "@/lib/expense-preview";
import { Overview, Balances } from "./overview";
const tabPanels = {
  Overview,
  Analysis,
  People,
  Settings,
  Route: RouteTab,
  Expenses,
  Balances,
} satisfies Record<Tab, React.ComponentType>;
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
      latest: Record<string, unknown>;
      decide: (apply: boolean) => void;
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
  async function mutate(
    action: string,
    body: Record<string, unknown>,
    onError?: (message: string) => void,
  ): Promise<boolean> {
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
      if (e instanceof ClientError && e.status === 409 && e.details) {
        const latest = e.details;
        await snap.refetch();
        const apply = await new Promise<boolean>((decide) =>
          setConflict({ latest, decide }),
        );
        if (!apply) return false;
        return mutate(
          action,
          {
            ...body,
            expected_version: latest.version ?? body.expected_version,
          },
          onError,
        );
      }
      if (before && action.startsWith("expenses")) await snap.refetch();
      const message = explain(e);
      setMsg(message);
      onError?.(message);
      return false;
    }
  }
  function resolveConflict(apply: boolean) {
    conflict?.decide(apply);
    setConflict(undefined);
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
  const ActivePanel = tabPanels[tab];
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
          <ActivePanel />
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
          <button
            aria-expanded={more}
            aria-controls={more ? "extra-trip-tabs" : undefined}
            onClick={() => setMore(!more)}
          >
            <Menu size={19} />
            More
          </button>
        </nav>
        {more && (
          <div className="more-menu" id="extra-trip-tabs">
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
          <Sheet
            label="Someone else changed this"
            onDismiss={() => resolveConflict(false)}
          >
            <h2>Someone else changed this</h2>
            <p>Review the current version before applying your draft.</p>
            <pre>{JSON.stringify(conflict.latest, null, 2)}</pre>
            <div className="actions">
              <Button
                variant="secondary"
                onClick={() => resolveConflict(false)}
              >
                Keep reviewing
              </Button>
              <Button onClick={() => resolveConflict(true)}>
                Apply my change anyway
              </Button>
            </div>
          </Sheet>
        )}
      </div>
    </WorkContext.Provider>
  );
}
