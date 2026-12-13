import { describe, expect, it } from "vitest";
import { getPlanStatus } from "@/components/plan-input/plan-status";
import { PLAN_MAX_LENGTH, PLAN_MIN_LENGTH } from "@/lib/map-schema";

const okPlan = "a".repeat(PLAN_MIN_LENGTH);

describe("getPlanStatus", () => {
  it("prompts for input when empty", () => {
    const s = getPlanStatus("", "");
    expect(s.countLabel).toBe("0 / 15,000");
    expect(s.hint).toMatch(/get started/);
    expect(s.request).toBeNull();
    expect(s.blockedReason).not.toBeNull();
  });

  it("asks for more detail below the minimum", () => {
    const s = getPlanStatus("a".repeat(PLAN_MIN_LENGTH - 1), "");
    expect(s.tooShort).toBe(true);
    expect(s.hint).toMatch(/Add a bit more detail.*1 more character\)/);
    expect(s.request).toBeNull();
  });

  it("counts the trimmed length, matching the schema", () => {
    const s = getPlanStatus(" ".repeat(60), "");
    expect(s.length).toBe(0);
    expect(s.request).toBeNull();
  });

  it("accepts a plan at the minimum and leaves out a blank title", () => {
    const s = getPlanStatus(`  ${okPlan}  `, "   ");
    expect(s.hint).toBeNull();
    expect(s.blockedReason).toBeNull();
    expect(s.request).toEqual({ plan: okPlan });
  });

  it("includes a trimmed title", () => {
    expect(getPlanStatus(okPlan, "  Weather App ").request).toEqual({ plan: okPlan, title: "Weather App" });
  });

  it("formats the count with separators", () => {
    expect(getPlanStatus("a".repeat(1240), "").countLabel).toBe("1,240 / 15,000");
  });

  it("accepts exactly the maximum", () => {
    expect(getPlanStatus("a".repeat(PLAN_MAX_LENGTH), "").request).not.toBeNull();
  });

  it("flags plans over the maximum", () => {
    const s = getPlanStatus("a".repeat(PLAN_MAX_LENGTH + 10), "");
    expect(s.tooLong).toBe(true);
    expect(s.hint).toMatch(/10 characters over/);
    expect(s.blockedReason).toMatch(/Shorten/);
    expect(s.request).toBeNull();
  });
});
