"use client";
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Stop } from "@/lib/types";
export default function RouteMap({ stops }: { stops: Stop[] }) {
  const ref = useRef<HTMLDivElement>(null),
    [error, set] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current, { scrollWheelZoom: false });
    const points: L.LatLngTuple[] = [];
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      // Identify the site to OSM without sharing the trip path.
      referrerPolicy: "strict-origin",
      maxZoom: 19,
    })
      .on("tileerror", () => set(true))
      .addTo(map);
    for (let i = 0; i < stops.length; i++) {
      const p = stops[i];
      if (p.lat === null || p.lng === null) continue;
      const pos: L.LatLngTuple = [p.lat, p.lng];
      points.push(pos);
      const label = document.createElement("span");
      label.textContent = p.name;
      L.circleMarker(pos, {
        radius: 8,
        color: "#312878",
        fillColor: "#ff9e55",
        fillOpacity: 1,
      })
        .bindTooltip(label)
        .addTo(map);
      const next = stops[i + 1];
      if (next && next.lat !== null && next.lng !== null)
        L.polyline([pos, [next.lat, next.lng]], {
          color: "#443889",
          weight: 3,
          dashArray: p.mode_to_next === "flight" ? "6 6" : undefined,
        }).addTo(map);
    }
    if (points.length > 1)
      map.fitBounds(L.latLngBounds(points), { padding: [25, 25], maxZoom: 12 });
    else map.setView(points[0] || [23.5, 79], points.length ? 9 : 4);
    return () => {
      map.remove();
    };
  }, [stops]);
  return (
    <section className="panel">
      <div
        ref={ref}
        aria-label="Route map"
        style={{ height: 310, zIndex: 0, borderRadius: 12 }}
      />
      {error && (
        <small>
          Map tiles are unavailable. Your itinerary is listed below.
        </small>
      )}
      {!stops.some((s) => s.lat !== null) && (
        <small>Edit a stop and save its latitude and longitude to place it on the map.</small>
      )}
    </section>
  );
}
