import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clock, LLMError, parseRetryAfter, TokenBucket, withRetry } from "@/lib/limiter";

const realNow = clock.now;
const realSleep = clock.sleep;

describe("TokenBucket", () => {
  let t = 0;
  const sleeps: number[] = [];
  beforeEach(() => {
    t = 0;
    sleeps.length = 0;
    clock.now = () => t;
    clock.sleep = async (ms) => {
      sleeps.push(ms);
      t += ms;
    };
  });
  afterEach(() => {
    clock.now = realNow;
    clock.sleep = realSleep;
  });

  it("allows a burst up to the per-minute limit, then waits", async () => {
    const b = new TokenBucket(3);
    await b.take();
    await b.take();
    await b.take();
    expect(sleeps).toEqual([]);
    await b.take();
    expect(sleeps).toEqual([20_000]); // one token refills every 60s / 3
  });

  it("takes several tokens at once (embedding limit counts each text)", async () => {
    const b = new TokenBucket(90);
    await b.take(60);
    expect(sleeps).toEqual([]);
    await b.take(60);
    expect(sleeps).toEqual([20_000]); // 30 short → 30 × 60s / 90
  });
});

describe("withRetry", () => {
  const sleeps: number[] = [];
  beforeEach(() => {
    sleeps.length = 0;
    clock.sleep = async (ms) => {
      sleeps.push(ms);
    };
  });
  afterEach(() => {
    clock.sleep = realSleep;
  });

  it("retries 429 and succeeds", async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new LLMError("rate", "gemini", 429, 2_000))
      .mockResolvedValueOnce("ok");
    await expect(withRetry(fn)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
    expect(sleeps).toEqual([2_000]);
  });

  it("gives up after the retry limit", async () => {
    const fn = vi.fn().mockRejectedValue(new LLMError("rate", "gemini", 429));
    await expect(withRetry(fn, { retries: 2 })).rejects.toThrow("rate");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("does not retry client errors", async () => {
    const fn = vi.fn().mockRejectedValue(new LLMError("bad", "groq", 400));
    await expect(withRetry(fn)).rejects.toThrow("bad");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("gives up at once when the server asks for a very long wait (daily quota)", async () => {
    const fn = vi.fn().mockRejectedValue(new LLMError("quota", "gemini", 429, 3_600_000));
    await expect(withRetry(fn)).rejects.toThrow("quota");
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sleeps).toEqual([]);
  });
});

describe("parseRetryAfter", () => {
  it("reads the header in seconds", () => expect(parseRetryAfter("7")).toBe(7_000));
  it("reads Gemini RetryInfo", () =>
    expect(parseRetryAfter(null, { error: { details: [{ "@type": "x" }, { retryDelay: "12.5s" }] } })).toBe(12_500));
  it("returns undefined when absent", () => expect(parseRetryAfter(null, {})).toBeUndefined());
});
