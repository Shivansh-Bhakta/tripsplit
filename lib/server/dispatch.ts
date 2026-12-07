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
  if (path[0] === "trips" && path.length >= 2) {
    const t = z.uuid().parse(path[1]),
      action = path.slice(2).join("/");
    if (!post && action === "") {
      const s = await rpc<Snapshot>("ts_snapshot", { t, h: bearer(req) });
      return {
        ...s,
        features: {
          tips: !!process.env.GEMINI_API_KEY,
          places: !!process.env.NOMINATIM_CONTACT,
        },
      };
    }
    if (post && action === "places")
      return places(t, bearer(req), await req.json());
    if (post && action === "suggest")
      return suggest(t, bearer(req), await req.json());
    if (!post && action === "revision")
      return rpc("ts_revision", { t, h: bearer(req) });
    if (post && action === "payments")
      return payment(t, bearer(req), await req.json());
    if (post && action.startsWith("manage/"))
      return manage(t, bearer(req), action.slice(7), await req.json());
    if (post && action.startsWith("stops"))
      return stopAction(t, bearer(req), action, await req.json());
    if (post && action.startsWith("expenses"))
      return expenseAction(t, bearer(req), action, await req.json());
    if (post && action === "recovery") return rotate(req, t, await req.json());
  }
  throw new ApiError("NOT_FOUND", "Page unavailable.", 404);
}
export async function handle(req: Request, path: string[]) {
  try {
    return Response.json(await dispatch(req, path), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    const err =
      e instanceof ApiError
        ? e
        : e instanceof z.ZodError
          ? new ApiError(
              "VALIDATION",
              e.issues
                .map((i) => i.path.join(".") + " " + i.message)
                .join(" · "),
              422,
            )
          : e instanceof SyntaxError
            ? new ApiError("VALIDATION", "Invalid request body.", 400)
            : new ApiError(
                "UNAVAILABLE",
                "Unable to complete the request. Please retry.",
                503,
              );
    return Response.json(
      { error: { code: err.code, message: err.message, details: err.details } },
      { status: err.status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
