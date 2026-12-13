"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PlanForm } from "@/components/plan-input/PlanForm";
import { UsageBadge } from "@/components/plan-input/UsageBadge";
import type { GenerateRequest, Usage } from "@/lib/map-schema";
import { fetchUsage, formatResetTime, isLimitReached } from "@/lib/usage";

export default function NewMapPage() {
  const [usage, setUsage] = useState<Usage | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchUsage(fetch, controller.signal).then((result) => {
      if (!controller.signal.aborted) setUsage(result);
    });
    return () => controller.abort();
  }, []);

  const limitReached = usage !== null && isLimitReached(usage);

  // F7 replaces this with the live build.
  function handleGenerate(request: GenerateRequest) {
    void request;
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex flex-col gap-3">
        <Link href="/" className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline">
          Back to home
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <h1 className="text-3xl font-semibold tracking-tight">Map your plan</h1>
          <UsageBadge usage={usage} />
        </div>
        <p className="max-w-xl text-muted-foreground">
          Paste your project plan below. A team of AI agents will read it and turn it into an interactive map of how the
          pieces fit together.
        </p>
      </header>

      <PlanForm
        onGenerate={handleGenerate}
        disabled={limitReached}
        disabledReason={
          limitReached && usage ? `You've used all of today's maps. ${formatResetTime(usage.resetsAt)}.` : undefined
        }
      />
    </main>
  );
}
