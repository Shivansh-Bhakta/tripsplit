import { z } from "zod";
import { rpc, ApiError } from "./db";
import { modes } from "../travel";
const fields = z
  .object({
    id: z.uuid().optional(),
    after: z.uuid().optional(),
    expected_version: z.int().nonnegative(),
    name: z.string().trim().min(1).max(120).optional(),
    lat: z.number().min(-90).max(90).nullable().optional(),
    lng: z.number().min(-180).max(180).nullable().optional(),
    notes: z.string().max(2000).optional(),
    arrival_at: z.iso.datetime().nullable().optional(),
    departure_at: z.iso.datetime().nullable().optional(),
    stay_minutes: z.int().nonnegative().nullable().optional(),
    mode_to_next: z.enum(modes).optional(),
  })
  .strict();
export async function stopAction(
  t: string,
  h: string,
  action: string,
  body: unknown,
) {
  const p = fields.parse(body);
  if (action === "stops/move" && p.id && p.after)
    return rpc("move_stop", {
      t,
      h,
      sid: p.id,
      anchor: p.after,
      expected_version: p.expected_version,
    });
  if (action === "stops/delete" && p.id)
    return rpc("delete_stop", {
      t,
      h,
      sid: p.id,
      expected_version: p.expected_version,
    });
  if (
    action === "stops" &&
    (p.expected_version > 0 ? p.id : p.name && p.after) &&
    (p.lat == null) === (p.lng == null)
  )
    return rpc("save_stop", {
      t,
      h,
      payload: p,
      expected_version: p.expected_version,
    });
  throw new ApiError("INVALID", "Check the stop details.", 422);
}
