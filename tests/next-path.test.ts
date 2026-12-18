import { describe, expect, it } from "vitest";
import { safeNextPath, signInPath } from "@/lib/next-path";

describe("safeNextPath", () => {
  it("keeps paths on this site", () => {
    expect(safeNextPath("/new")).toBe("/new");
    expect(safeNextPath("/map/abc?x=1#top")).toBe("/map/abc?x=1#top");
  });

  it.each([null, undefined, "", "new", "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "javascript:alert(1)"])(
    "falls back to /projects for %j",
    (next) => expect(safeNextPath(next)).toBe("/projects"),
  );

  it("round-trips through the sign-in link", () => {
    const next = new URL(signInPath("/map/a b?x=1&y=2"), "http://localhost").searchParams.get("next");
    expect(next).toBe("/map/a b?x=1&y=2");
  });
});
