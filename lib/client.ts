"use client";
import type { Identity } from "./server/identity";
export class ClientError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  body?: unknown,
  t?: string,
): Promise<T> {
  const token = t && localStorage.getItem("ts:session:" + t);
  const res = await fetch("/api/" + path, {
    method: body === undefined ? "GET" : "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    cache: "no-store",
  });
  const json = await res.json();
  if (!res.ok)
    throw new ClientError(
      res.status,
      json.error?.message || "Request failed.",
      json.error?.details,
    );
  return json;
}
export function remember(v: Identity) {
  localStorage.setItem("ts:session:" + v.tripId, v.sessionToken);
  localStorage.setItem("ts:last", v.tripId);
  if (v.recoverySecret)
    localStorage.setItem("ts:recovery:" + v.tripId, v.recoverySecret);
}
export function recoveryLink(secret: string) {
  return location.origin + "/recover#" + secret;
}
export const explain = (e: unknown) =>
  e instanceof Error ? e.message : "Unable to complete the request.";
