import { demo } from "./demo";
import { places, suggest } from "./places";
import type { Snapshot } from "../types";
import { payment, report } from "./settle";
import { manage } from "./manage";
import { stopAction } from "./stops";
import { expenseAction } from "./expenses";
import { z } from "zod";
import { ApiError, bearer, limit, rpc } from "./db";
import { createTrip, joinTrip, recover, rotate } from "./identity";
export async function dispatch(req: Request, path: string[]) {
  const route = path.join("/"),
    post = req.method === "POST";
  if (!post && path[0] === "report" && path.length === 2)
    return report(z.uuid().parse(path[1]));
  if (route === "demo" && post) {
    await limit(req, "demo", 15);
    return demo();
  }
  if (route === "recover" && post) return recover(req);
  if (post && ["trips", "join"].includes(route)) {
    await limit(req, route, 30);
    const input = await req.json();
    return route === "trips" ? createTrip(input) : joinTrip(input);
  }
  if (path[0] !== "trips" || path.length < 2) throw missingRoute();
  const tripId = z.uuid().parse(path[1]);
  const action = path.slice(2).join("/");
  if (!post) {
    if (action === "revision")
      return rpc("ts_revision", { t: tripId, h: bearer(req) });
    if (action !== "") throw missingRoute();
    const snapshot = await rpc<Snapshot>("ts_snapshot", {
      t: tripId,
      h: bearer(req),
    });
    return {
      ...snapshot,
      features: {
        tips: !!process.env.GEMINI_API_KEY,
        places: !!process.env.NOMINATIM_CONTACT,
      },
    };
  }

  if (action === "recovery") return rotate(req, tripId, await req.json());
  const sessionHash = bearer(req);
  const body: unknown = await req.json();
  switch (path[2]) {
    case "manage":
      if (path.length === 4) return manage(tripId, sessionHash, path[3], body);
      break;
    case "stops":
      return stopAction(tripId, sessionHash, action, body);
    case "expenses":
      return expenseAction(tripId, sessionHash, action, body);
    case "payments":
      if (path.length === 3) return payment(tripId, sessionHash, body);
      break;
    case "places":
      if (path.length === 3) return places(tripId, sessionHash, body);
      break;
    case "suggest":
      if (path.length === 3) return suggest(tripId, sessionHash, body);
      break;
  }
  throw missingRoute();
}
function missingRoute() {
  return new ApiError("NOT_FOUND", "Page unavailable.", 404);
}
export async function handle(req: Request, path: string[]) {
  try {
    return Response.json(await dispatch(req, path), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    const err = apiError(e);
    return Response.json(
      { error: { code: err.code, message: err.message, details: err.details } },
      { status: err.status, headers: { "Cache-Control": "no-store" } },
    );
  }
}

function apiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof z.ZodError) {
    const message = error.issues
      .map((issue) =>
        [issue.path.join("."), issue.message].filter(Boolean).join(" "),
      )
      .join(" · ");
    return new ApiError("VALIDATION", message, 422);
  }
  if (error instanceof SyntaxError)
    return new ApiError("VALIDATION", "Invalid request body.", 400);
  return new ApiError(
    "UNAVAILABLE",
    "Unable to complete the request. Please retry.",
    503,
  );
}
