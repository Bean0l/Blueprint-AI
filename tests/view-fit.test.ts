import { describe, expect, it } from "vitest";
import { boundsOf, contains, expandedChangeCount, pushedOffScreen, visibleArea } from "@/components/map/view-fit";

describe("boundsOf", () => {
  it("returns null for no boxes", () => {
    expect(boundsOf([])).toBeNull();
  });

  it("wraps every box", () => {
    expect(
      boundsOf([
        { x: 0, y: 10, width: 100, height: 50 },
        { x: -20, y: 100, width: 40, height: 40 },
      ]),
    ).toEqual({ x: -20, y: 10, width: 120, height: 130 });
  });
});

describe("visibleArea", () => {
  it("is the canvas size at zoom 1 with no pan", () => {
    expect(visibleArea([0, 0, 1], 800, 600)).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });

  it("accounts for pan and zoom", () => {
    expect(visibleArea([-100, 50, 2], 800, 600)).toEqual({ x: 50, y: -25, width: 400, height: 300 });
  });
});

describe("contains", () => {
  const outer = { x: 0, y: 0, width: 100, height: 100 };

  it("is true for a box inside", () => {
    expect(contains(outer, { x: 10, y: 10, width: 50, height: 50 })).toBe(true);
  });

  it("allows a small rounding margin", () => {
    expect(contains(outer, { x: -0.5, y: 0, width: 100.8, height: 100 })).toBe(true);
  });

  it("is false for a box that sticks out", () => {
    expect(contains(outer, { x: 60, y: 10, width: 50, height: 50 })).toBe(false);
  });
});

describe("expandedChangeCount", () => {
  it("counts added and removed ids", () => {
    expect(expandedChangeCount(new Set(["a", "b"]), new Set(["b", "c", "d"]))).toBe(3);
  });

  it("is 1 for a single toggle", () => {
    expect(expandedChangeCount(new Set(["a"]), new Set(["a", "b"]))).toBe(1);
  });

  it("is 0 for the same ids in a new set", () => {
    expect(expandedChangeCount(new Set(["a"]), new Set(["a"]))).toBe(0);
  });
});

describe("pushedOffScreen", () => {
  const view = { x: 0, y: 0, width: 1000, height: 600 };
  const small = { x: 10, y: 10, width: 500, height: 300 };
  const big = { x: 10, y: 10, width: 1400, height: 300 };

  it("is true when the map fit before and doesn't now", () => {
    expect(pushedOffScreen(view, small, big)).toBe(true);
  });

  it("is false when the map still fits", () => {
    expect(pushedOffScreen(view, small, small)).toBe(false);
  });

  it("is false when the map already didn't fit (the user zoomed in)", () => {
    expect(pushedOffScreen(view, big, { ...big, width: 2000 })).toBe(false);
  });

  it("is false without bounds", () => {
    expect(pushedOffScreen(view, null, big)).toBe(false);
  });
});
