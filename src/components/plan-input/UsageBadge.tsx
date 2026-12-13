import type { Usage } from "@/lib/map-schema";
import { formatResetTime, isLimitReached, usageLabel } from "@/lib/usage";
import { cn } from "@/lib/utils";

type UsageBadgeProps = {
  /** null hides the badge (backend not ready, request failed, or still loading). */
  usage: Usage | null;
};

export function UsageBadge({ usage }: UsageBadgeProps) {
  if (usage === null) return null;
  const reached = isLimitReached(usage);

  return (
    <p
      role="status"
      className={cn(
        "inline-flex w-fit flex-wrap items-center gap-x-2 rounded-full border px-3 py-1 text-xs",
        reached ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-border bg-muted/40 text-muted-foreground",
      )}
    >
      <span className="font-medium">{usageLabel(usage)}</span>
      {reached && <span>{formatResetTime(usage.resetsAt)}</span>}
    </p>
  );
}
