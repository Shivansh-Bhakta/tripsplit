"use client";
import { useState } from "react";
import { DndContext, closestCenter } from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowUp,
  ArrowDown,
  GripVertical,
  MapPin,
  Plus,
  Pencil,
  Trash2,
  TrainFront,
  Car,
  Bus,
  Plane,
  Bike,
  Footprints,
  X,
} from "lucide-react";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { Button } from "./ui/button";
import { useWork } from "./workspace-context";
import type { Stop } from "@/lib/types";
import { modes, distance, speeds, type Mode } from "@/lib/travel";
import dynamic from "next/dynamic";
import { PlaceSearch, Tips } from "./places";
const RouteMap = dynamic(() => import("./route-map"), { ssr: false });
const icons = {
  car: Car,
  bus: Bus,
  train: TrainFront,
  flight: Plane,
  bike: Bike,
  walk: Footprints,
};
export function RouteTab() {
  const { s, mutate, writable } = useWork(),
    [map, showMap] = useState(false),
    [form, setForm] = useState<{ stop?: Stop; after?: string }>();
  const move = (i: number, j: number) => {
    if (!writable || j < 1 || j >= s.stops.length - 1 || i === j) return;
    const p = s.stops[i];
    void mutate("stops/move", {
      id: p.id,
      after: s.stops[j < i ? j - 1 : j].id,
      expected_version: p.version,
    });
  };
  return (
    <>
      <div className="section-head">
        <h2>Trip route</h2>
        <Button variant="secondary" onClick={() => showMap(!map)}>
          {map ? "Hide map" : "Show map"}
        </Button>
      </div>
      {map && <RouteMap stops={s.stops} />}
      <DndContext
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (over)
            move(
              s.stops.findIndex((p) => p.id === active.id),
              s.stops.findIndex((p) => p.id === over.id),
            );
        }}
      >
        <SortableContext
          items={s.stops.map((p) => p.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="timeline">
            {s.stops.map((p, i) => (
              <StopRow
                key={p.id}
                p={p}
                i={i}
                edit={() => setForm({ stop: p })}
                add={() => setForm({ after: p.id })}
                move={move}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
      {form && <StopForm {...form} close={() => setForm(undefined)} />}
    </>
  );
}
function StopRow({
  p,
  i,
  edit,
  add,
  move,
}: {
  p: Stop;
  i: number;
  edit: () => void;
  add: () => void;
  move: (i: number, j: number) => void;
}) {
  const { s, writable, mutate } = useWork(),
    drag = useSortable({ id: p.id, disabled: !writable || p.kind !== "stop" }),
    next = s.stops[i + 1],
    dist = next && distance(p, next),
    Icon = icons[p.mode_to_next as Mode] || MapPin;
  return (
    <article
      ref={drag.setNodeRef}
      style={{
        transform: CSS.Transform.toString(drag.transform),
        transition: drag.transition,
      }}
      className="stop-card panel"
    >
      <div className="row">
        <span className="pin">
          <MapPin />
        </span>
        <div className="grow">
          <small>{p.kind}</small>
          <h3>{p.name}</h3>
        </div>
        {writable && (
          <button aria-label={"Edit " + p.name} onClick={edit}>
            <Pencil size={17} />
          </button>
        )}
        {writable && p.kind === "stop" && (
          <>
            <button
              aria-label={"Move up " + p.name}
              disabled={i <= 1}
              onClick={() => move(i, i - 1)}
            >
              <ArrowUp size={16} />
            </button>
            <button
              aria-label={"Move down " + p.name}
              disabled={i >= s.stops.length - 2}
              onClick={() => move(i, i + 1)}
            >
              <ArrowDown size={16} />
            </button>
            <button
              aria-label={"Drag " + p.name}
              {...drag.attributes}
              {...drag.listeners}
            >
              <GripVertical size={16} />
            </button>
            <button
              aria-label={"Remove " + p.name}
              onClick={() =>
                mutate("stops/delete", {
                  id: p.id,
                  expected_version: p.version,
                })
              }
            >
              <Trash2 size={16} />
            </button>
          </>
        )}
      </div>
      {s.features?.tips && <Tips id={p.id} />}
      {p.notes && <p>{p.notes}</p>}
      {p.arrival_at && (
        <small>
          Arrival{" "}
          {formatInTimeZone(p.arrival_at, s.trip.timezone, "dd MMM HH:mm")}
        </small>
      )}
      {p.departure_at && (
        <small>
          Departure{" "}
          {formatInTimeZone(p.departure_at, s.trip.timezone, "dd MMM HH:mm")}
        </small>
      )}
      {p.stay_minutes !== null && <small>Stay {p.stay_minutes} min</small>}
      {next && (
        <div className="leg">
          <Icon size={18} />
          <select
            disabled={!writable}
            aria-label={"Mode from " + p.name}
            value={p.mode_to_next || ""}
            onChange={(ev) =>
              mutate("stops", {
                id: p.id,
                expected_version: p.version,
                mode_to_next: ev.target.value,
              })
            }
          >
            <option value="" disabled>
              Choose mode
            </option>
            {modes.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          {dist != null && (
            <small>
              Estimate · {Math.round(dist)} km{" "}
              {p.mode_to_next &&
                "· " +
                  Math.round((dist / speeds[p.mode_to_next as Mode]) * 60) +
                  " min"}
            </small>
          )}
          {writable && (
            <Button variant="ghost" onClick={add}>
              <Plus size={15} />
              Add stop after {p.name}
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
function StopForm({
  stop: p,
  after,
  close,
}: {
  stop?: Stop;
  after?: string;
  close: () => void;
}) {
  const { s, mutate } = useWork(),
    [busy, set] = useState(false);
  const zone = s.trip.timezone;
  return (
    <div className="overlay">
      <section className="sheet" role="dialog">
        <div className="section-head">
          <h2>{p ? "Edit stop" : "Add stop"}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget),
              time = (k: string) =>
                d.get(k)
                  ? fromZonedTime(String(d.get(k)), zone).toISOString()
                  : null,
              num = (k: string) => (d.get(k) ? Number(d.get(k)) : null);
            set(true);
            const fields = {
              name: String(d.get("name")),
              notes: String(d.get("notes")),
              lat: num("lat"),
              lng: num("lng"),
              arrival_at: time("arrival"),
              departure_at: time("departure"),
              stay_minutes: num("stay"),
            };
            const changed = Object.fromEntries(
              Object.entries(fields).filter(([k, v]) => {
                if (!p) return true;
                const old = p[k as keyof Stop];
                return k === "arrival_at" || k === "departure_at"
                  ? (old ? new Date(String(old)).toISOString() : null) !== v
                  : old !== v;
              }),
            );
            if ("lat" in changed || "lng" in changed) {
              changed.lat = fields.lat;
              changed.lng = fields.lng;
            }
            const ok = await mutate("stops", {
              id: p?.id,
              after,
              expected_version: p?.version || 0,
              ...changed,
            });
            set(false);
            if (ok) close();
          }}
        >
          <label>
            Stop name
            <input
              name="name"
              defaultValue={p?.name}
              required
              maxLength={120}
            />
          </label>
          {s.features?.places && <PlaceSearch />}
          <div className="pair">
            <label>
              Latitude
              <input
                type="number"
                step="any"
                name="lat"
                min="-90"
                max="90"
                defaultValue={p?.lat ?? ""}
              />
            </label>
            <label>
              Longitude
              <input
                type="number"
                step="any"
                name="lng"
                min="-180"
                max="180"
                defaultValue={p?.lng ?? ""}
              />
            </label>
          </div>
          <label>
            Arrival ({zone})
            <input
              type="datetime-local"
              name="arrival"
              defaultValue={
                p?.arrival_at
                  ? formatInTimeZone(p.arrival_at, zone, "yyyy-MM-dd'T'HH:mm")
                  : ""
              }
            />
          </label>
          <label>
            Departure ({zone})
            <input
              type="datetime-local"
              name="departure"
              defaultValue={
                p?.departure_at
                  ? formatInTimeZone(p.departure_at, zone, "yyyy-MM-dd'T'HH:mm")
                  : ""
              }
            />
          </label>
          <label>
            Stay in minutes
            <input
              type="number"
              min="0"
              name="stay"
              defaultValue={p?.stay_minutes ?? ""}
            />
          </label>
          <label>
            Notes
            <textarea name="notes" defaultValue={p?.notes} />
          </label>
          <Button disabled={busy}>Save stop</Button>
        </form>
      </section>
    </div>
  );
}
