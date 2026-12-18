import type { Color, Level } from "@/lib/map-schema";

/** One accent per domain, tuned for a dark background. */
export const ACCENTS: Record<Color, string> = {
  blue: "#60a5fa",
  green: "#4ade80",
  purple: "#c084fc",
  orange: "#fb923c",
  pink: "#f472b6",
  teal: "#2dd4bf",
  yellow: "#facc15",
  red: "#f87171",
};

export type NodeColors = {
  /** The domain's full accent, for edges, icons and highlights. */
  accent: string;
  background: string;
  border: string;
};

// Domains are the strongest; services and tools use softer shades of the same accent.
const STRENGTH: Record<Level, { background: number; border: number }> = {
  domain: { background: 0.16, border: 1 },
  service: { background: 0.1, border: 0.6 },
  tool: { background: 0.06, border: 0.35 },
};

function withAlpha(hex: string, alpha: number): string {
  const value = parseInt(hex.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Colors for a node, given its domain's color and its own level. */
export function getNodeColors(color: Color, level: Level): NodeColors {
  const accent = ACCENTS[color];
  const strength = STRENGTH[level];
  return {
    accent,
    background: withAlpha(accent, strength.background),
    border: withAlpha(accent, strength.border),
  };
}
