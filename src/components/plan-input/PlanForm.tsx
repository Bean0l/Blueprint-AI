"use client";

import { useId, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { GenerateRequest } from "@/lib/map-schema";
import { cn } from "@/lib/utils";
import { usePlanDraftStore } from "@/store/plan-draft-store";
import { getPlanStatus } from "./plan-status";

const PLACEHOLDER = `Example:
We're building a weather app. Users search for a city and see the current weather and a 5-day forecast.
The frontend is a React site. A small backend calls a public weather API and caches results for 10 minutes.
Signed-in users can save favorite cities, stored in a database.`;

type PlanFormProps = {
  onGenerate: (request: GenerateRequest) => void;
  /** Turns Generate off, for example when the daily limit is used up or a build is running. */
  disabled?: boolean;
  /** Shown under the button when `disabled` is true. */
  disabledReason?: string;
};

export function PlanForm({ onGenerate, disabled = false, disabledReason }: PlanFormProps) {
  const { title, plan, setTitle, setPlan } = usePlanDraftStore();
  const id = useId();
  const titleId = `${id}-title`;
  const planId = `${id}-plan`;
  const countId = `${id}-count`;
  const hintId = `${id}-hint`;
  const reasonId = `${id}-reason`;

  const status = getPlanStatus(plan, title);
  const canSubmit = !disabled && status.request !== null;
  const reason = disabled ? (disabledReason ?? null) : status.blockedReason;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || status.request === null) return;
    onGenerate(status.request);
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-6" noValidate>
      <div className="flex flex-col gap-2">
        <Label htmlFor={titleId}>
          Project title <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id={titleId}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Weather App"
          autoComplete="off"
          maxLength={80}
          className="h-10"
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-end justify-between gap-4">
          <Label htmlFor={planId}>Your project plan</Label>
          <span
            id={countId}
            className={cn(
              "text-xs tabular-nums",
              status.tooLong ? "font-medium text-destructive" : "text-muted-foreground",
            )}
          >
            {status.countLabel}
          </span>
        </div>
        <Textarea
          id={planId}
          value={plan}
          onChange={(e) => setPlan(e.target.value)}
          placeholder={PLACEHOLDER}
          aria-describedby={`${countId} ${hintId}`}
          aria-invalid={status.tooLong || undefined}
          spellCheck
          className="field-sizing-fixed min-h-64 resize-y text-base leading-relaxed sm:min-h-80 md:text-sm"
        />
        <p
          id={hintId}
          aria-live="polite"
          className={cn("min-h-5 text-sm", status.tooLong ? "text-destructive" : "text-muted-foreground")}
        >
          {status.hint}
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p id={reasonId} className="order-2 text-sm text-muted-foreground sm:order-1">
          {reason}
        </p>
        <Button
          type="submit"
          size="lg"
          disabled={!canSubmit}
          focusableWhenDisabled
          aria-describedby={reason ? reasonId : undefined}
          className="order-1 h-11 w-full px-6 text-base sm:order-2 sm:w-auto"
        >
          Generate map
        </Button>
      </div>
    </form>
  );
}
