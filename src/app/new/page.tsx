"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LiveBuild } from "@/components/live-build/LiveBuild";
import { useLiveBuild } from "@/components/live-build/use-live-build";
import { PlanForm } from "@/components/plan-input/PlanForm";
import { UsageBadge } from "@/components/plan-input/UsageBadge";
import { signInPath } from "@/lib/next-path";
import { cn } from "@/lib/utils";
import { fetchUsage, formatResetTime, isLimitReached, type UsageResult } from "@/lib/usage";

export default function NewMapPage() {
  const [usageResult, setUsageResult] = useState<UsageResult | null>(null);
  const usageController = useRef<AbortController | null>(null);

  const refreshUsage = useCallback(() => {
    usageController.current?.abort();
    const controller = new AbortController();
    usageController.current = controller;
    void fetchUsage(fetch, controller.signal).then((result) => {
      if (!controller.signal.aborted) setUsageResult(result);
    });
  }, []);

  useEffect(() => {
    refreshUsage();
    return () => usageController.current?.abort();
  }, [refreshUsage]);

  const usage = usageResult?.status === "ok" ? usageResult.usage : null;
  const signedOut = usageResult?.status === "signed-out";
  const { phase, error, start, retry, stop } = useLiveBuild({
    onBuildChange: refreshUsage,
    mapsAreSaved: usage !== null,
  });
  const building = phase !== "idle";
  const limitReached = usage !== null && isLimitReached(usage);

  return (
    <main
      className={cn(
        "mx-auto flex w-full flex-1 flex-col gap-8 px-4 py-8 sm:px-6",
        building ? "max-w-screen-2xl sm:py-6 lg:h-[calc(100dvh-3.5rem)]" : "max-w-3xl sm:py-12",
      )}
    >
      {/* The form stays mounted while hidden so "Edit plan" brings back the same text. */}
      <div hidden={building} className="flex flex-col gap-8">
        <header className="flex flex-col gap-3">
          <Link href="/" className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline">
            Back to home
          </Link>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <h1 className="text-3xl font-semibold tracking-tight">Map your plan</h1>
            <UsageBadge usage={usage} />
          </div>
          <p className="max-w-xl text-muted-foreground">
            Paste your project plan below. A team of AI agents will read it and turn it into an interactive map of how
            the pieces fit together.
          </p>
        </header>

        {signedOut && (
          <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            <Link href={signInPath("/new")} className="text-foreground underline underline-offset-4">
              Sign in
            </Link>{" "}
            to make a map. Anything you type here will be waiting when you come back.
          </p>
        )}

        <PlanForm
          onGenerate={start}
          disabled={limitReached || building || signedOut}
          disabledReason={
            signedOut
              ? "Sign in to make a map."
              : limitReached && usage
                ? `You've used all of today's maps. ${formatResetTime(usage.resetsAt)}.`
                : undefined
          }
        />
      </div>

      {building && <LiveBuild phase={phase} error={error} onRetry={retry} onEditPlan={stop} />}
    </main>
  );
}
