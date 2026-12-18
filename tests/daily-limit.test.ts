import { afterEach, describe, expect, it, vi } from "vitest";
import { dailyLimit, dayWindow, limitReachedMessage } from "@/lib/server/daily-limit";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("daily limit", () => {
  it("uses the UTC day, resetting at the next UTC midnight", () => {
    const { start, resetsAt } = dayWindow(new Date("2026-12-20T23:59:00-08:00"));
    expect(start.toISOString()).toBe("2026-12-21T00:00:00.000Z");
    expect(resetsAt.toISOString()).toBe("2026-12-22T00:00:00.000Z");
  });

  it("reads DAILY_GENERATION_LIMIT, defaulting to 5", () => {
    vi.stubEnv("DAILY_GENERATION_LIMIT", "");
    expect(dailyLimit()).toBe(5);
    vi.stubEnv("DAILY_GENERATION_LIMIT", "12");
    expect(dailyLimit()).toBe(12);
    vi.stubEnv("DAILY_GENERATION_LIMIT", "lots");
    expect(dailyLimit()).toBe(5);
  });

  it("matches the contract's limit message", () => {
    expect(limitReachedMessage(5)).toBe("You've reached today's limit of 5 maps. Try again tomorrow.");
    expect(limitReachedMessage(1)).toBe("You've reached today's limit of 1 map. Try again tomorrow.");
  });
});
