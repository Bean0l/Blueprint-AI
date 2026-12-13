import {
  GenerateRequestSchema,
  PLAN_MAX_LENGTH,
  PLAN_MIN_LENGTH,
  type GenerateRequest,
} from "@/lib/map-schema";

export type PlanStatus = {
  /** Length after trimming, the same number the schema checks. */
  length: number;
  /** "1,240 / 15,000" */
  countLabel: string;
  tooShort: boolean;
  tooLong: boolean;
  /** Friendly hint shown under the textarea, or null when the plan is fine. */
  hint: string | null;
  /** Short reason shown next to the disabled Generate button, or null when it can be pressed. */
  blockedReason: string | null;
  /** The validated request, or null when the form can't be sent yet. */
  request: GenerateRequest | null;
};

const fmt = (n: number) => n.toLocaleString("en-US");

export function getPlanStatus(plan: string, title: string): PlanStatus {
  const length = plan.trim().length;
  const tooShort = length < PLAN_MIN_LENGTH;
  const tooLong = length > PLAN_MAX_LENGTH;

  let hint: string | null = null;
  if (length === 0) {
    hint = "Paste or type your project plan to get started.";
  } else if (tooShort) {
    const missing = PLAN_MIN_LENGTH - length;
    hint = `Add a bit more detail so the agents have something to work with (${fmt(missing)} more ${missing === 1 ? "character" : "characters"}).`;
  } else if (tooLong) {
    hint = `Your plan is ${fmt(length - PLAN_MAX_LENGTH)} characters over the ${fmt(PLAN_MAX_LENGTH)} limit. Try trimming it down.`;
  }

  // A blank title is left out instead of sent as "", which the schema rejects.
  const trimmedTitle = title.trim();
  const parsed = GenerateRequestSchema.safeParse(
    trimmedTitle ? { plan, title: trimmedTitle } : { plan },
  );

  return {
    length,
    countLabel: `${fmt(length)} / ${fmt(PLAN_MAX_LENGTH)}`,
    tooShort,
    tooLong,
    hint,
    request: parsed.success ? parsed.data : null,
    blockedReason: parsed.success
      ? null
      : tooLong
        ? "Shorten your plan to generate a map."
        : tooShort
          ? `Add at least ${fmt(PLAN_MIN_LENGTH)} characters to generate a map.`
          : "Check your plan and title.",
  };
}
