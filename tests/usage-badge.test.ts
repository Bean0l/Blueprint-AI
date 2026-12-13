import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UsageBadge } from "@/components/plan-input/UsageBadge";

const render = (usage: Parameters<typeof UsageBadge>[0]["usage"]) => renderToString(createElement(UsageBadge, { usage }));

describe("UsageBadge", () => {
  it("shows maps left for a mocked response", () => {
    const html = render({ used: 2, limit: 5, resetsAt: "2099-01-01T05:00:00Z" });
    expect(html).toContain("3 of 5 maps left today");
    expect(html).not.toContain("Resets");
  });

  it("shows the reset time when the limit is reached", () => {
    const html = render({ used: 5, limit: 5, resetsAt: "2099-01-01T05:00:00Z" });
    expect(html).toContain("0 of 5 maps left today");
    expect(html).toContain("Resets");
  });

  it("renders nothing without usage (for example a 501)", () => {
    expect(render(null)).toBe("");
  });
});
