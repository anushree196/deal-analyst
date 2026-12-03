// Per-provider token bucket + retry with backoff on 429/5xx.
// In-memory, so it limits one server instance; the daily DB quota (session 3.1) caps the rest.
import { envInt } from "./env";

export type ProviderName = "gemini" | "groq";

export class LLMError extends Error {
  constructor(
    message: string,
    public provider: ProviderName,
    public status?: number,
    public retryAfterMs?: number,
  ) {
    super(message);
    this.name = "LLMError";
  }
  get isRateLimit() {
    return this.status === 429;
  }
  get isRetryable() {
    return this.status === 429 || (this.status !== undefined && this.status >= 500);
  }
}

// Swappable for tests.
export const clock = {
  now: () => Date.now(),
  sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
};

export class TokenBucket {
  private tokens: number;
  private last: number;
  constructor(private perMinute: number) {
    this.tokens = perMinute;
    this.last = clock.now();
  }
  private refill() {
    const now = clock.now();
    this.tokens = Math.min(this.perMinute, this.tokens + ((now - this.last) * this.perMinute) / 60_000);
    this.last = now;
  }
  async take(): Promise<void> {
    for (;;) {
      this.refill();
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      const waitMs = Math.ceil(((1 - this.tokens) * 60_000) / this.perMinute);
      await clock.sleep(waitMs);
    }
  }
}

export interface RetryOptions {
  retries?: number; // extra attempts after the first
  baseMs?: number;
  maxWaitMs?: number; // a server asking us to wait longer than this = give up now (e.g. daily quota)
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const { retries = 3, baseMs = 1_000, maxWaitMs = 30_000 } = opts;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (!(err instanceof LLMError) || !err.isRetryable || attempt >= retries) throw err;
      const backoff = baseMs * 2 ** attempt + Math.floor(Math.random() * 250);
      const wait = err.retryAfterMs ?? backoff;
      if (wait > maxWaitMs) throw err;
      await clock.sleep(wait);
    }
  }
}

const buckets = new Map<ProviderName, TokenBucket>();

function bucketFor(provider: ProviderName): TokenBucket {
  let b = buckets.get(provider);
  if (!b) {
    b = new TokenBucket(envInt(provider === "gemini" ? "GEMINI_RPM" : "GROQ_RPM"));
    buckets.set(provider, b);
  }
  return b;
}

/** Run one provider request under its rate limit, retrying 429/5xx with backoff. */
export function limited<T>(provider: ProviderName, fn: () => Promise<T>, opts?: RetryOptions): Promise<T> {
  return withRetry(async () => {
    await bucketFor(provider).take();
    return fn();
  }, opts);
}

/** Test helper. */
export function resetLimiter() {
  buckets.clear();
}

/** Parse Retry-After header (seconds) or Gemini's RetryInfo "30s". */
export function parseRetryAfter(header: string | null, body?: unknown): number | undefined {
  if (header) {
    const s = Number(header);
    if (Number.isFinite(s)) return s * 1000;
  }
  const details = (body as { error?: { details?: Array<{ retryDelay?: string }> } })?.error?.details;
  const delay = details?.find((d) => d.retryDelay)?.retryDelay;
  if (delay) {
    const m = /^([\d.]+)s$/.exec(delay);
    if (m) return Math.ceil(Number(m[1]) * 1000);
  }
  return undefined;
}
