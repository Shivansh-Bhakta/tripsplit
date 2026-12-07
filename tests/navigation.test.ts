import { it, expect } from "vitest";
import { tabs } from "../lib/navigation";
it("offers all trip workspaces", () => expect(new Set(tabs).size).toBe(7));
