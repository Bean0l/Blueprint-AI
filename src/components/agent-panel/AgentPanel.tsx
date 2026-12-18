"use client";

import { RotateCcw } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import type { AgentName } from "@/lib/map-schema";
import { useMapStore } from "@/store/map-store";
import { AgentRow } from "./AgentRow";

export type AgentPanelError = {
  message: string;
  retryable: boolean;
};

export type AgentPanelProps = {
  /** Placement from the page, like a fixed width beside the map. */
  className?: string;
  /** The friendly error from the stream, if the build failed. */
  error?: AgentPanelError | null;
  /** Called by the "Try again" button. Shown only when the error is retryable. */
  onRetry?: () => void;
};

const AGENTS: readonly { id: AgentName; name: string; role: string }[] = [
  { id: "manager", name: "Manager", role: "Reads your plan and hands out jobs" },
  { id: "architecture", name: "Architect", role: "Finds the main parts of your project" },
  { id: "features", name: "Feature planner", role: "Breaks each part into services" },
  { id: "tech", name: "Tech picker", role: "Picks the tools for each service" },
];

export function AgentPanel({ className, error, onRetry }: AgentPanelProps) {
  const agents = useMapStore((state) => state.agents);

  const statuses = AGENTS.map(({ id }) => agents[id].status);
  const headline = error
    ? "The build stopped"
    : statuses.every((status) => status === "done")
      ? "Your map is ready"
      : statuses.some((status) => status !== "waiting")
        ? "Building your map"
        : "Ready to start";

  return (
    <section
      aria-label="AI agents"
      className={cn("flex flex-col gap-3 rounded-xl border border-border bg-card p-3 text-card-foreground", className)}
    >
      <header className="px-1">
        <h2 className="text-sm font-semibold">Your AI team</h2>
        <p aria-live="polite" className="text-xs text-muted-foreground">
          {headline}
        </p>
      </header>

      <ol className="flex flex-col gap-1">
        {AGENTS.map(({ id, name, role }) => (
          <AgentRow key={id} name={name} role={role} state={agents[id]} />
        ))}
      </ol>

      {error && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-red-400/40 bg-red-400/5 p-3">
          <p className="text-sm">{error.message}</p>
          {error.retryable && onRetry && (
            <Button variant="outline" size="sm" className="self-start" onClick={onRetry}>
              <RotateCcw aria-hidden data-icon="inline-start" />
              Try again
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
