// Server-side env access. Read lazily so missing keys fail the call that needs them,
// not the whole app at import time.

const DEFAULTS: Record<string, string> = {
  GEMINI_MODEL: "gemini-3.5-flash",
  GEMINI_LITE_MODEL: "gemini-3.5-flash-lite",
  GEMINI_EMBED_MODEL: "gemini-embedding-001",
  EMBED_DIM: "768",
  GROQ_MODEL: "openai/gpt-oss-120b",
  GEMINI_RPM: "10",
  GROQ_RPM: "30",
  EMBED_TPM: "90", // texts embedded per minute (Gemini free limit: 100)
};

export function env(name: string): string | undefined {
  const v = process.env[name];
  if (v !== undefined && v.trim() !== "") return v.trim();
  return DEFAULTS[name];
}

export function requireEnv(name: string): string {
  const v = env(name);
  if (!v) throw new Error(`Missing environment variable ${name} (see .env.example)`);
  return v;
}

export function envInt(name: string): number {
  const n = Number.parseInt(env(name) ?? "", 10);
  if (!Number.isFinite(n)) throw new Error(`Environment variable ${name} must be a number`);
  return n;
}
