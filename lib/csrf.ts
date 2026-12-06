// CSRF guard (3.3): state-changing requests must come from this site. Browsers send Origin on
// cross-site POST/PUT/DELETE; requests without one (curl, server-to-server) carry no cookies a
// victim's browser would add, so they're allowed. Pure.
export function isCrossSiteWrite(method: string, origin: string | null, host: string | null): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase())) return false;
  if (!origin) return false;
  try {
    return new URL(origin).host !== host;
  } catch {
    return true; // "null" origin (sandboxed iframe, file://) etc.
  }
}
