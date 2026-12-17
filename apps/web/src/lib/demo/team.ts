import type { TeamMember } from "./types";

export const TENANT = { name: "Maple Title", phone: "(512) 555-0100" } as const;

export const TEAM: readonly TeamMember[] = [
  { id: "dana", name: "Dana Kim", role: "Closer" },
  { id: "sam", name: "Sam Ortiz", role: "Processor" },
  { id: "priya", name: "Priya Nair", role: "Escrow officer" },
];

export const CURRENT_USER: TeamMember = { id: "dana", name: "Dana Kim", role: "Closer" };

/** The demo "now". Fixed so screens and tests never depend on the clock. */
export const DEMO_NOW = "2026-12-17T08:30";

export function memberById(id: string): TeamMember | undefined {
  return TEAM.find((member) => member.id === id);
}
