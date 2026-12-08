"use client";
import { createContext, useContext } from "react";
import type { Snapshot } from "@/lib/types";
import type { tabs } from "@/lib/navigation";
export type Tab = (typeof tabs)[number];
export type Work = {
  s: Snapshot;
  admin: boolean;
  writable: boolean;
  today: string;
  mutate: (
    action: string,
    body: Record<string, unknown>,
    onError?: (message: string) => void,
  ) => Promise<boolean>;
  go: (tab: Tab) => void;
};
export const WorkContext = createContext<Work | null>(null);
export function useWork() {
  const ctx = useContext(WorkContext);
  if (!ctx) throw Error("Missing trip");
  return ctx;
}
