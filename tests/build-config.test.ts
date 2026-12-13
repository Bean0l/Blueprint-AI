import { describe, expect, it } from "vitest";
import { buildingProjectInfo, parseFailAt, shouldUseFakeStream } from "@/components/live-build/build-config";

describe("shouldUseFakeStream", () => {
  it("uses the fake stream when unset or true", () => {
    expect(shouldUseFakeStream(undefined)).toBe(true);
    expect(shouldUseFakeStream("")).toBe(true);
    expect(shouldUseFakeStream("true")).toBe(true);
  });

  it("uses the real stream only when set to false", () => {
    expect(shouldUseFakeStream("false")).toBe(false);
    expect(shouldUseFakeStream(" FALSE ")).toBe(false);
  });
});

describe("parseFailAt", () => {
  it("reads a known agent", () => {
    expect(parseFailAt("?fail=features")).toBe("features");
    expect(parseFailAt("?x=1&fail=manager")).toBe("manager");
  });

  it("ignores missing or unknown values", () => {
    expect(parseFailAt("")).toBeUndefined();
    expect(parseFailAt("?fail=")).toBeUndefined();
    expect(parseFailAt("?fail=robot")).toBeUndefined();
  });
});

describe("buildingProjectInfo", () => {
  it("uses the title as the project name", () => {
    expect(buildingProjectInfo("  Weather App ")).toEqual({
      name: "Weather App",
      summary: "Your AI team is building this map.",
    });
  });

  it("returns null without a title", () => {
    expect(buildingProjectInfo(undefined)).toBeNull();
    expect(buildingProjectInfo("   ")).toBeNull();
  });
});
