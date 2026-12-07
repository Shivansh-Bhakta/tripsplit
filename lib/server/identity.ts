import { z } from "zod";
import { ApiError, bearer, hash, joinCode, limit, rpc, secret } from "./db";
const name = z.string().trim().min(1).max(90);
export const tripFields = z
  .object({
    name,
    origin: name,
    destination: name,
    yourName: name,
    start: z.iso.date(),
    end: z.iso.date(),
    currency: z.enum([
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
    ]),
    timezone: z
      .string()
      .default("Asia/Kolkata")
      .refine((v) => {
        try {
          Intl.DateTimeFormat("en", { timeZone: v });
          return true;
        } catch {
          return false;
        }
      }),
  })
  .strict();
export const createInput = tripFields.refine(
  (v) =>
    v.end >= v.start &&
    Date.parse(v.end) - Date.parse(v.start) <= 3660 * 86400000,
  "End date precedes start date",
);
const joinInput = z
  .object({ code: z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/), name })
  .strict();
export type Identity = {
  tripId: string;
  memberId: string;
  code?: string;
  sessionToken: string;
  recoverySecret?: string;
};
export async function createTrip(input: unknown) {
  const p = createInput.parse(input),
    recoverySecret = secret(),
    sessionToken = secret();
  for (let i = 0; i < 5; i++) {
    try {
      const row = await rpc<Pick<Identity, "tripId" | "memberId" | "code">>(
        "ts_create",
        { p, r: hash(recoverySecret), h: hash(sessionToken), c: joinCode() },
      );
      return { ...row, recoverySecret, sessionToken };
    } catch (e) {
      if (!(e instanceof ApiError && e.code === "DUPLICATE" && i < 4)) throw e;
    }
  }
  throw Error("code");
}
export async function joinTrip(input: unknown) {
  const p = joinInput.parse(input),
    recoverySecret = secret(),
    sessionToken = secret();
  const row = await rpc<Pick<Identity, "tripId" | "memberId" | "code">>(
    "ts_join",
    { c: p.code, n: p.name, r: hash(recoverySecret), h: hash(sessionToken) },
  );
  return { ...row, recoverySecret, sessionToken };
}
export async function recover(req: Request) {
  try {
    await limit(req, "recover", 12);
    const { secret: value } = z
      .object({ secret: z.string().regex(/^[\w-]{43}$/) })
      .strict()
      .parse(await req.json());
    const sessionToken = secret();
    const row = await rpc<Pick<Identity, "tripId" | "memberId">>("ts_recover", {
      r: hash(value),
      h: hash(sessionToken),
    });
    return { ...row, sessionToken };
  } catch {
    throw new ApiError(
      "RECOVERY_FAILED",
      "Unable to recover this membership.",
      400,
    );
  }
}
export async function rotate(req: Request, t: string, input: unknown) {
  const { memberId } = z.object({ memberId: z.uuid() }).strict().parse(input);
  const recoverySecret = secret(),
    sessionToken = secret();
  const row = await rpc<{ self: boolean; tripId: string; memberId: string }>(
    "ts_rotate",
    {
      t,
      h: bearer(req),
      target: memberId,
      r: hash(recoverySecret),
      new_h: hash(sessionToken),
    },
  );
  return { ...row, recoverySecret, ...(row.self ? { sessionToken } : {}) };
}
