"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Copy,
  KeyRound,
  Share2,
  Compass,
  Plus,
  Ticket,
  MapPin,
  ArrowUpRight,
  Route,
  Wallet,
  Users,
} from "lucide-react";
import { api, explain, recoveryLink, remember } from "@/lib/client";
import type { Identity } from "@/lib/server/identity";
import { Button } from "./ui/button";
export function Brand() {
  return (
    <Link className="brand" href="/">
      <span>
        <Compass size={24} />
      </span>
      TripSplit
    </Link>
  );
}
export function Share({ value, label }: { value: string; label: string }) {
  const [msg, set] = useState("");
  return (
    <div className="share">
      <input
        aria-label={label}
        readOnly
        value={value}
        onFocus={(e) => e.target.select()}
      />
      <div className="actions">
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              set("Copied");
            } catch {
              set("Select the link and copy it manually.");
            }
          }}
        >
          <Copy size={16} />
          Copy
        </Button>
        <a
          className="button secondary"
          href={"https://wa.me/?text=" + encodeURIComponent(value)}
          target="_blank"
          rel="noreferrer"
        >
          <Share2 size={16} />
          WhatsApp
        </a>
        <small role="status">{msg}</small>
      </div>
    </div>
  );
}
export function RecoveryCard({
  secret,
  onDone,
}: {
  secret: string;
  onDone: () => void;
}) {
  return (
    <section className="panel recovery">
      <KeyRound size={28} />
      <h2>Your private recovery link</h2>
      <p>Save this link. It is the only way to get back in on a new device.</p>
      <Share label="Private recovery link" value={recoveryLink(secret)} />
      <Button onClick={onDone}>
        Continue to trip <ArrowRight size={16} />
      </Button>
    </section>
  );
}
export function Recover() {
  const router = useRouter(),
    attempt = useRef(0),
    [msg, set] = useState("Opening your trip…");
  useEffect(() => {
    async function exchange() {
      const secret = location.hash.slice(1);
      if (!secret) {
        if (!attempt.current) set("Unable to recover this membership.");
        return;
      }
      const current = ++attempt.current;
      history.replaceState(history.state, "", "/recover");
      set("Opening your trip…");
      try {
        const v = await api<Identity>("recover", { secret });
        if (current !== attempt.current || location.pathname !== "/recover")
          return;
        remember({ ...v, recoverySecret: secret });
        router.replace("/trip/" + v.tripId);
      } catch (e) {
        if (current === attempt.current) set(explain(e));
      }
    }
    void exchange();
    window.addEventListener("hashchange", exchange);
    return () => window.removeEventListener("hashchange", exchange);
  }, [router]);
  return (
    <main className="narrow">
      <Brand />
      <section className="panel">
        <KeyRound />
        <h1>Recover membership</h1>
        <p role="status">{msg}</p>
        <Link href="/">Back to TripSplit</Link>
      </section>
    </main>
  );
}
export function Start({
  mode,
  code = "",
}: {
  mode: "create" | "join" | "home";
  code?: string;
}) {
  const [identity, setIdentity] = useState<Identity>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [last, setLast] = useState("");
  const router = useRouter();
  useEffect(() => {
    setLast(localStorage.getItem("ts:last") || "");
  }, []);
  async function submit(path: string, body: unknown) {
    setError("");
    setBusy(true);
    try {
      const v = await api<Identity>(path, body);
      remember(v);
      setIdentity(v);
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }
  if (identity?.recoverySecret)
    return (
      <main className="narrow">
        <Brand />
        <RecoveryCard
          secret={identity.recoverySecret}
          onDone={() => router.replace("/trip/" + identity.tripId)}
        />
        {identity.code && (
          <section className="panel">
            <h2>Invite your group</h2>
            <p>Anyone with this invite can join as a new member.</p>
            <Share
              label="Shared invite"
              value={location.origin + "/join/" + identity.code}
            />
          </section>
        )}
      </main>
    );
  return (
    <>
      <header className="top">
        <Brand />
        <Link className="button secondary" href="/join">
          Join with code <ArrowUpRight size={16} />
        </Link>
      </header>
      {mode === "home" ? (
        <main className="landing">
          <div className="hero">
            <div className="hero-copy">
              <div className="eyebrow">
                <Route size={16} /> Collaborative trip planner
              </div>
              <h1>
                Go together.
                <br />
                <em>Split fairly.</em>
              </h1>
              <p>
                Plan every stop, track shared expenses, and settle up with your
                travel crew.
              </p>
              <div className="actions">
                <Link className="button primary" href="/create">
                  <Plus size={17} />
                  Create a trip
                </Link>
                <Button
                  disabled={busy}
                  variant="secondary"
                  onClick={() => submit("demo", {})}
                >
                  {busy ? "Preparing demo…" : "Try the live demo"}
                  <ArrowRight size={16} />
                </Button>
              </div>
              {last && (
                <Link className="textlink" href={"/trip/" + last}>
                  Return to your trip →
                </Link>
              )}
              {error && <p role="alert">{error}</p>}
            </div>
            <div className="postcard">
              <div
                className="postcard-photo"
                role="img"
                aria-label="Palace architecture in Rajasthan"
              />
              <div className="postcard-caption">
                <span>
                  <MapPin size={17} /> Rajasthan, India
                </span>
                <Route size={23} />
              </div>
            </div>
          </div>
          <div className="landing-grid">
            {[
              [
                Route,
                "Plan the route",
                "Set stops and choose how to travel each leg.",
              ],
              [
                Wallet,
                "Share expenses",
                "Split each cost among the people who took part.",
              ],
              [Users, "Settle up", "See who owes whom when the trip ends."],
            ].map(([icon, title, desc]) => {
              const Icon = icon as typeof Route;
              return (
                <article key={String(title)}>
                  <Icon />
                  <h3>{String(title)}</h3>
                  <p>{String(desc)}</p>
                </article>
              );
            })}
          </div>
        </main>
      ) : (
        <main className="narrow">
          <section className="panel">
            <div className="eyebrow">
              {mode === "join" ? <Ticket /> : <Compass />}Trip workspace
            </div>
            <h1>{mode === "join" ? "Join a trip" : "Create a trip"}</h1>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const entries = Object.fromEntries(
                  new FormData(e.currentTarget),
                );
                if (mode === "join")
                  entries.code = String(entries.code).trim().toUpperCase();
                submit(mode === "join" ? "join" : "trips", entries);
              }}
            >
              {mode === "join" ? (
                <label>
                  Join code
                  <input
                    name="code"
                    defaultValue={code}
                    required
                    maxLength={6}
                    minLength={6}
                    placeholder="6-character code"
                    autoCapitalize="characters"
                  />
                </label>
              ) : (
                <>
                  <label>
                    Trip name
                    <input
                      required
                      name="name"
                      placeholder="Rajasthan road trip"
                      maxLength={90}
                    />
                  </label>
                  <div className="pair">
                    <label>
                      Origin
                      <input required name="origin" maxLength={90} />
                    </label>
                    <label>
                      Destination
                      <input required name="destination" maxLength={90} />
                    </label>
                  </div>
                  <div className="pair">
                    <label>
                      Start date
                      <input name="start" type="date" required />
                    </label>
                    <label>
                      End date
                      <input name="end" type="date" required />
                    </label>
                  </div>
                  <label>
                    Base currency
                    <select name="currency">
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
                </>
              )}
              <label>
                Your name
                <input
                  required
                  name={mode === "join" ? "name" : "yourName"}
                  maxLength={90}
                  autoComplete="given-name"
                />
              </label>
              {error && <p role="alert">{error}</p>}
              <Button disabled={busy}>
                {busy
                  ? "Saving…"
                  : mode === "join"
                    ? "Join as a new member"
                    : "Create trip"}
                <ArrowRight size={16} />
              </Button>
            </form>
          </section>
        </main>
      )}
    </>
  );
}
