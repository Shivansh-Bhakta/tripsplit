"use client";
import { useState } from "react";
import { api, explain } from "@/lib/client";
import { useWork } from "./workspace-context";
import { Button } from "./ui/button";
export function PlaceSearch() {
  const { s } = useWork(),
    [rows, set] = useState<{ name: string; lat: number; lng: number }[]>([]),
    [msg, note] = useState(""),
    [busy, loading] = useState(false);
  return (
    <div>
      <Button
        type="button"
        variant="secondary"
        disabled={busy}
        onClick={async (e) => {
          const form = e.currentTarget.form;
          if (!form) return;
          loading(true);
          try {
            const r = await api<typeof rows>(
              "trips/" + s.trip.id + "/places",
              { query: new FormData(form).get("name") },
              s.trip.id,
            );
            set(r);
            note(
              r.length
                ? "Select a place"
                : "No results. Enter coordinates manually or leave them blank.",
            );
          } catch (err) {
            note(explain(err));
          } finally {
            loading(false);
          }
        }}
      >
        Look up coordinates
      </Button>
      <small role="status">{msg}</small>
      {rows.map((p, i) => (
        <button
          key={i}
          type="button"
          onClick={(e) => {
            const f = e.currentTarget.form!;
            (f.elements.namedItem("lat") as HTMLInputElement).value = String(
              p.lat,
            );
            (f.elements.namedItem("lng") as HTMLInputElement).value = String(
              p.lng,
            );
            set([]);
            note("Coordinates selected");
          }}
        >
          {p.name}
        </button>
      ))}
      {rows.length > 0 && <small>© OpenStreetMap contributors</small>}
    </div>
  );
}
export function Tips({ id }: { id: string }) {
  const { s } = useWork(),
    [tips, set] = useState<Record<string, string> | null>(null),
    [hint, note] = useState(""),
    [loading, setLoading] = useState(false);
  return (
    <div>
      <button
        className="textlink"
        disabled={loading}
        onClick={async () => {
          setLoading(true);
          note("Loading…");
          try {
            const v = await api<Record<string, string> | null>(
              "trips/" + s.trip.id + "/suggest",
              { id },
              s.trip.id,
            );
            set(v);
            note(
              v ? "AI suggestion, verify locally" : "Suggestions unavailable.",
            );
          } catch {
            note("Suggestions unavailable.");
          } finally {
            setLoading(false);
          }
        }}
      >
        Travel tips
      </button>
      <small role="status">{hint}</small>
      {tips &&
        Object.entries(tips).map(([k, v]) => (
          <p key={k}>
            <b>{k === "bestTime" ? "Best time" : k}</b> · {v}
          </p>
        ))}
    </div>
  );
}
