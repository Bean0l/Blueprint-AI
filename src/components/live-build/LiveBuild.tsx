"use client";

import { CircleCheck, PencilLine } from "lucide-react";
import { AgentPanel, type AgentPanelError } from "@/components/agent-panel/AgentPanel";
import { MapCanvas } from "@/components/map/MapCanvas";
import { Button } from "@/components/ui/button";
import { useMapStore } from "@/store/map-store";
import type { BuildPhase } from "./use-live-build";

type LiveBuildProps = {
  phase: Exclude<BuildPhase, "idle">;
  error: AgentPanelError | null;
  onRetry: () => void;
  /** Back to the form with the plan text kept. */
  onEditPlan: () => void;
};

/** The agent panel beside the growing map (stacked on a phone). */
export function LiveBuild({ phase, error, onRetry, onEditPlan }: LiveBuildProps) {
  const projectName = useMapStore((s) => s.project?.name);
  const hasNodes = useMapStore((s) => s.nodes.length > 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{projectName ?? "Your map"}</h1>
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {phase === "building" && "Your AI team is reading the plan. The map grows as each agent finishes."}
            {phase === "error" && "The build stopped before the map was finished."}
            {phase === "done" && (
              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                <CircleCheck aria-hidden className="size-4" />
                Done. This was a practice run, so the map isn&apos;t saved.
              </span>
            )}
          </p>
        </div>
        <Button variant="outline" onClick={onEditPlan} className="self-start sm:self-auto">
          <PencilLine aria-hidden data-icon="inline-start" />
          {phase === "done" ? "Map another plan" : "Edit plan"}
        </Button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        <AgentPanel error={error} onRetry={onRetry} className="shrink-0 lg:w-80 lg:self-start" />

        <section
          aria-label="Project map"
          className="relative h-[65dvh] min-h-80 overflow-hidden rounded-xl border border-border bg-card lg:h-auto lg:flex-1"
        >
          <MapCanvas />
          {!hasNodes && (
            <p className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted-foreground">
              {phase === "error" ? "No map yet." : "The map will appear here as the agents work."}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
