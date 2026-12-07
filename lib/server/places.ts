import { z } from "zod";
import { rpc } from "./db";
import type { Snapshot } from "../types";
const cached = new Map<string, { name: string; lat: number; lng: number }[]>();
export const tipsSchema = z
  .object({
    place: z.string().min(1).max(450),
    food: z.string().min(1).max(450),
    bestTime: z.string().min(1).max(450),
    safety: z.string().min(1).max(450),
  })
  .strict();
export async function places(t: string, h: string, body: unknown) {
  await rpc("ts_revision", { t, h });
  const { query } = z
    .object({ query: z.string().trim().min(2).max(100) })
    .parse(body);
  if (!process.env.NOMINATIM_CONTACT) return [];
  const key = query.toLowerCase();
  if (cached.has(key)) return cached.get(key);
  if (
    !(await rpc("ts_limit", { b: "place-search-global", cap: 1, seconds: 1 }))
  )
    return [];
  try {
    const url = new URL(
      "search",
      process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org/",
    );
    url.search = new URLSearchParams({
      q: query,
      format: "jsonv2",
      limit: "4",
    }).toString();
    const res = await fetch(url, {
      headers: {
        "User-Agent": "TripSplit/1.0 (" + process.env.NOMINATIM_CONTACT + ")",
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const rows = z
      .array(
        z.object({
          display_name: z.string(),
          lat: z.coerce.number(),
          lon: z.coerce.number(),
        }),
      )
      .parse(await res.json())
      .map((v) => ({ name: v.display_name, lat: v.lat, lng: v.lon }));
    if (cached.size > 500) cached.clear();
    cached.set(key, rows);
    return rows;
  } catch {
    return [];
  }
}
export async function suggest(t: string, h: string, body: unknown) {
  const { id } = z.object({ id: z.uuid() }).parse(body),
    s = await rpc<Snapshot>("ts_snapshot", { t, h }),
    stop = s.stops.find((x) => x.id === id);
  if (!stop) return null;
  const args = { t, h, sid: id, v: stop.version },
    existing = await rpc("ts_suggestion", { ...args, data: null });
  if (existing) return existing;
  const key = process.env.GEMINI_API_KEY;
  if (
    !key ||
    s.trip.status === "closed" ||
    !(await rpc("ts_limit", { b: "tips:" + s.me, cap: 3, seconds: 60 }))
  )
    return null;
  try {
    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        encodeURIComponent(model) +
        ":generateContent",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text:
                    "Give a short travel tip in each requested field for this place name: " +
                    JSON.stringify(stop.name),
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: Object.fromEntries(
                ["place", "food", "bestTime", "safety"].map((k) => [
                  k,
                  { type: "STRING" },
                ]),
              ),
              required: ["place", "food", "bestTime", "safety"],
            },
          },
        }),
      },
    );
    if (!res.ok) return null;
    const result = await res.json();
    const data = tipsSchema.parse(
      JSON.parse(result.candidates[0].content.parts[0].text),
    );
    return await rpc("ts_suggestion", { ...args, data });
  } catch {
    return null;
  }
}
