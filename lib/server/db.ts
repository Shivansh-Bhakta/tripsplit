import { createHash, randomBytes, randomInt } from "node:crypto";
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public details?: unknown,
  ) {
    super(message);
  }
}
export const secret = () => randomBytes(32).toString("base64url");
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const joinCode = () =>
  Array.from(
    { length: 6 },
    () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[randomInt(32)],
  ).join("");
const faults: Record<string, [number, string]> = {
  UNAUTHORIZED: [401, "Open your private recovery link to sign in."],
  FORBIDDEN: [403, "Your role does not allow this change."],
  CLOSED: [403, "This trip is closed."],
  NOT_FOUND: [404, "This item is unavailable."],
  INVITE_UNAVAILABLE: [404, "This invite is unavailable."],
  CONFLICT: [409, "Someone else changed this item."],
  INVALID: [422, "Check the supplied values."],
  LAST_ADMIN: [422, "Choose another active admin first."],
  CURRENCY_LOCKED: [422, "Currency is locked after the first expense."],
};
export async function rpc<T>(
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  const url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new ApiError("CONFIG", "Connect the trip database to continue.", 503);
  const res = await fetch(url.replace(/\/$/, "") + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: key,
      ...(!key.startsWith("sb_secret_")
        ? { authorization: "Bearer " + key }
        : {}),
      "content-type": "application/json",
    },
    body: JSON.stringify(args),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const fault = faults[err.message];
    if (fault)
      throw new ApiError(
        err.message,
        fault[1],
        fault[0],
        err.details ? tryJson(err.details) : undefined,
      );
    if (err.code === "23505")
      throw new ApiError("DUPLICATE", "This item already exists.", 409);
    throw new ApiError(
      "DATABASE",
      "The database could not complete this request.",
      503,
    );
  }
  return res.json();
}
function tryJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
export function bearer(req: Request) {
  const match = /^Bearer ([\w-]{43})$/.exec(
    req.headers.get("authorization") || "",
  );
  if (!match) throw new ApiError("UNAUTHORIZED", faults.UNAUTHORIZED[1], 401);
  return hash(match[1]);
}
export async function limit(req: Request, scope: string, cap: number) {
  const ip =
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0] || "local";
  if (!(await rpc("ts_limit", { b: scope + ":" + hash(ip), cap, seconds: 60 })))
    throw new ApiError("LIMIT", "Please try again in a minute.", 429);
}
