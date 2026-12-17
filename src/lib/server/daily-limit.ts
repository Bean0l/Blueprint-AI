import type { Usage } from "@/lib/map-schema";
import { serviceClient, type BackendClient, type BackendConfig } from "@/lib/server/backend";
import { StorageError } from "@/lib/server/projects";

/*
 * Each user may build DAILY_GENERATION_LIMIT maps per day (UTC). A run counts from the moment
 * it starts, so leaving the page halfway still uses one. Runs that fail don't count.
 */

const DEFAULT_LIMIT = 5;

export function dailyLimit(): number {
  const raw = process.env.DAILY_GENERATION_LIMIT?.trim();
  const value = raw ? Number(raw) : NaN;
  return Number.isInteger(value) && value >= 0 ? value : DEFAULT_LIMIT;
}

/** Start of today and of tomorrow, in UTC. */
export function dayWindow(now = new Date()): { start: Date; resetsAt: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return { start, resetsAt: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export function limitReachedMessage(limit: number): string {
  return `You've reached today's limit of ${limit} map${limit === 1 ? "" : "s"}. Try again tomorrow.`;
}

export type Claim = { allowed: true; generationId: number } | { allowed: false; usage: Usage };

/** Records a new generation if the user is under today's limit. Safe against parallel requests. */
export async function claimGeneration(config: BackendConfig, userId: string, now = new Date()): Promise<Claim> {
  const limit = dailyLimit();
  const { start, resetsAt } = dayWindow(now);
  const { data, error } = await serviceClient(config).rpc("claim_generation", {
    p_owner_id: userId,
    p_limit: limit,
    p_since: start.toISOString(),
  });
  if (error) throw new StorageError("claim generation", error);

  const row = (data as { allowed: boolean; used: number; generation_id: number | null }[])[0];
  if (!row?.allowed || row.generation_id === null) {
    return { allowed: false, usage: { used: row?.used ?? limit, limit, resetsAt: resetsAt.toISOString() } };
  }
  return { allowed: true, generationId: row.generation_id };
}

/** Marks a generation finished. A failed one stops counting toward the limit. */
export async function finishGeneration(
  config: BackendConfig,
  generationId: number,
  status: "completed" | "failed",
): Promise<void> {
  const { error } = await serviceClient(config).from("generations").update({ status }).eq("id", generationId);
  if (error) console.error("finish generation failed", JSON.stringify(error));
}

/** Today's usage for the signed-in user (row level security limits the count to their rows). */
export async function getUsage(client: BackendClient, now = new Date()): Promise<Usage> {
  const { start, resetsAt } = dayWindow(now);
  const { count, error } = await client
    .from("generations")
    .select("id", { count: "exact", head: true })
    .gte("created_at", start.toISOString())
    .neq("status", "failed");
  if (error) throw new StorageError("read usage", error);
  return { used: count ?? 0, limit: dailyLimit(), resetsAt: resetsAt.toISOString() };
}
