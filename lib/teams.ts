// Team roles and the active-workspace choice. Pure, so it can be tested offline.

export type Role = "owner" | "member" | "viewer";

export interface Team {
  id: string;
  name: string;
  is_demo: boolean;
  created_at: string;
  role: Role;
}

/** Cookie holding the active team id; always re-checked against the user's memberships. */
export const TEAM_COOKIE = "da_team";

/** Owners and members change data and spend quota; viewers (the demo) only read and chat. */
export function canWrite(role: Role | null | undefined): boolean {
  return role === "owner" || role === "member";
}

/**
 * The active team: the cookie's team if the user belongs to it; otherwise their own (non-demo)
 * workspace, oldest first; otherwise any team they belong to (the demo, for the demo viewer).
 */
export function pickTeam(teams: Team[], cookie: string | undefined): Team {
  if (!teams.length) throw new Error("no teams");
  const chosen = cookie ? teams.find((t) => t.id === cookie) : undefined;
  if (chosen) return chosen;
  const own = teams.filter((t) => !t.is_demo).sort((a, b) => a.created_at.localeCompare(b.created_at));
  return own.find((t) => t.role === "owner") ?? own[0] ?? teams[0];
}

/** Only same-site paths are allowed as a post-login redirect. */
export function safeNext(next: string | null | undefined, fallback = "/deals"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
