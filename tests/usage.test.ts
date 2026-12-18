import { describe, expect, it } from "vitest";
import { fetchUsage, formatResetTime, isLimitReached, mapsLeft, usageLabel } from "@/lib/usage";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const valid = { used: 2, limit: 5, resetsAt: "2026-12-21T05:00:00Z" };

describe("fetchUsage", () => {
  it("returns usage for a valid response", async () => {
    const usage = await fetchUsage(async () => jsonResponse(valid));
    expect(usage).toEqual({ status: "ok", usage: valid });
  });

  it("calls /api/usage", async () => {
    let calledWith = "";
    await fetchUsage(async (url) => {
      calledWith = url;
      return jsonResponse(valid);
    });
    expect(calledWith).toBe("/api/usage");
  });

  it("is unavailable when the backend is not set up (503)", async () => {
    const usage = await fetchUsage(async () => jsonResponse({ error: "This feature isn't available yet." }, 503));
    expect(usage).toEqual({ status: "unavailable" });
  });

  it("tells signed out apart from other errors", async () => {
    expect(await fetchUsage(async () => jsonResponse({ error: "Sign in" }, 401))).toEqual({ status: "signed-out" });
    expect(await fetchUsage(async () => jsonResponse({ error: "Oops" }, 500))).toEqual({ status: "unavailable" });
  });

  it("is unavailable when the request throws", async () => {
    expect(
      await fetchUsage(async () => {
        throw new TypeError("Failed to fetch");
      }),
    ).toEqual({ status: "unavailable" });
  });

  it("is unavailable when the body does not match the schema", async () => {
    expect(await fetchUsage(async () => jsonResponse({ used: "2", limit: 5 }))).toEqual({ status: "unavailable" });
    expect(await fetchUsage(async () => jsonResponse({ ...valid, resetsAt: "tomorrow" }))).toEqual({ status: "unavailable" });
  });

  it("is unavailable when the body is not JSON", async () => {
    expect(await fetchUsage(async () => new Response("<html>", { status: 200 }))).toEqual({ status: "unavailable" });
  });
});

describe("usage helpers", () => {
  it("builds the label", () => {
    expect(usageLabel({ ...valid, used: 2 })).toBe("3 of 5 maps left today");
    expect(usageLabel({ ...valid, used: 0, limit: 1 })).toBe("1 of 1 map left today");
  });

  it("never shows a negative count", () => {
    expect(mapsLeft({ ...valid, used: 7 })).toBe(0);
    expect(usageLabel({ ...valid, used: 7 })).toBe("0 of 5 maps left today");
  });

  it("knows when the limit is reached", () => {
    expect(isLimitReached({ ...valid, used: 4 })).toBe(false);
    expect(isLimitReached({ ...valid, used: 5 })).toBe(true);
    expect(isLimitReached({ ...valid, used: 6 })).toBe(true);
  });
});

describe("formatResetTime", () => {
  const tz = "UTC";
  const now = new Date("2026-12-20T15:00:00Z");

  it("shows a time for later today", () => {
    expect(formatResetTime("2026-12-20T21:00:00Z", now, tz)).toBe("Resets at 9:00 PM");
  });

  it("says tomorrow for the next day", () => {
    expect(formatResetTime("2026-12-21T05:00:00Z", now, tz)).toBe("Resets tomorrow at 5:00 AM");
  });

  it("names the weekday when further out", () => {
    expect(formatResetTime("2026-12-23T05:00:00Z", now, tz)).toBe("Resets Wednesday at 5:00 AM");
  });

  it("handles a reset time already passed", () => {
    expect(formatResetTime("2026-12-20T14:00:00Z", now, tz)).toBe("Resets any moment now");
  });
});
