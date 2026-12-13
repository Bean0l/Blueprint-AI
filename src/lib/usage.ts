import { UsageSchema, type Usage } from "@/lib/map-schema";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Loads today's map usage. Returns null when the backend is not ready (501),
 * the request fails, or the response does not match the schema.
 * Never throws, so callers can simply hide the badge.
 */
export async function fetchUsage(fetchImpl: FetchLike = fetch, signal?: AbortSignal): Promise<Usage | null> {
  try {
    const response = await fetchImpl("/api/usage", { signal, cache: "no-store" });
    if (!response.ok) return null;
    const parsed = UsageSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function mapsLeft(usage: Usage): number {
  return Math.max(0, usage.limit - usage.used);
}

export function isLimitReached(usage: Usage): boolean {
  return usage.used >= usage.limit;
}

export function usageLabel(usage: Usage): string {
  const unit = usage.limit === 1 ? "map" : "maps";
  return `${mapsLeft(usage)} of ${usage.limit} ${unit} left today`;
}

/** Friendly reset time, like "Resets at 9:00 PM" or "Resets tomorrow at 9:00 PM". */
export function formatResetTime(resetsAt: string, now: Date = new Date(), timeZone?: string): string {
  const reset = new Date(resetsAt);
  const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(reset);
  const dayKey = (date: Date) =>
    new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(date);

  if (reset.getTime() <= now.getTime()) return "Resets any moment now";
  if (dayKey(reset) === dayKey(now)) return `Resets at ${time}`;
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  if (dayKey(reset) === dayKey(tomorrow)) return `Resets tomorrow at ${time}`;
  const day = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone }).format(reset);
  return `Resets ${day} at ${time}`;
}
