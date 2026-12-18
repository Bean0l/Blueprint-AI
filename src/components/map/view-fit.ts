/** A rectangle in map coordinates. */
export type Rect = { x: number; y: number; width: number; height: number };

/** The smallest rectangle around all boxes, or null when there are none. */
export function boundsOf(boxes: readonly Rect[]): Rect | null {
  if (boxes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of boxes) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** The part of the map that is on screen, given the pan and zoom ([x, y, zoom]) and the canvas size in pixels. */
export function visibleArea(transform: readonly [number, number, number], width: number, height: number): Rect {
  const [tx, ty, zoom] = transform;
  return { x: (0 - tx) / zoom, y: (0 - ty) / zoom, width: width / zoom, height: height / zoom };
}

/** True when inner lies inside outer, allowing a small margin for rounding. */
export function contains(outer: Rect, inner: Rect, margin = 1): boolean {
  return (
    inner.x >= outer.x - margin &&
    inner.y >= outer.y - margin &&
    inner.x + inner.width <= outer.x + outer.width + margin &&
    inner.y + inner.height <= outer.y + outer.height + margin
  );
}

/** How many ids were added or removed between two expand states. */
export function expandedChangeCount(before: ReadonlySet<string>, after: ReadonlySet<string>): number {
  let count = 0;
  for (const id of before) if (!after.has(id)) count++;
  for (const id of after) if (!before.has(id)) count++;
  return count;
}

/**
 * After a single expand or collapse, refit only when the map used to fit on screen and now doesn't.
 * A user who zoomed in on purpose (so the map already didn't fit) is left alone.
 */
export function pushedOffScreen(view: Rect, before: Rect | null, after: Rect | null): boolean {
  if (before === null || after === null) return false;
  return contains(view, before) && !contains(view, after);
}
