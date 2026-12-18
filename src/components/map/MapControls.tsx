"use client";

import { Panel, useReactFlow } from "@xyflow/react";
import { ChevronsDownUp, ChevronsUpDown, Maximize, ZoomIn, ZoomOut, type LucideIcon } from "lucide-react";
import { useMapStore } from "@/store/map-store";

/** A plain number would mean pixels, so the padding is a percentage of the canvas. */
export const FIT_OPTIONS = { padding: "7%", duration: 300 } as const;

type ControlButtonProps = {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
};

function ControlButton({ label, icon: Icon, onClick }: ControlButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex size-9 items-center justify-center text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-zinc-300"
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

/**
 * Zoom, fit and expand buttons in the bottom corner of the map (top corner on phones, so the bottom sheet can't cover them).
 * Expand all and collapse all call onBulkChange so MapCanvas refits after the new layout.
 */
export function MapControls({ onBulkChange }: { onBulkChange: () => void }) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const expandAll = useMapStore((s) => s.expandAll);
  const collapseAll = useMapStore((s) => s.collapseAll);

  return (
    <Panel position="bottom-left" className="max-md:top-0! max-md:bottom-auto!">
      <div
        role="toolbar"
        aria-label="Map controls"
        className="flex flex-col divide-y divide-zinc-800 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/95 shadow-lg"
      >
        <ControlButton label="Zoom in" icon={ZoomIn} onClick={() => void zoomIn({ duration: 200 })} />
        <ControlButton label="Zoom out" icon={ZoomOut} onClick={() => void zoomOut({ duration: 200 })} />
        <ControlButton label="Fit map to screen" icon={Maximize} onClick={() => void fitView(FIT_OPTIONS)} />
        <ControlButton
          label="Expand all"
          icon={ChevronsUpDown}
          onClick={() => {
            onBulkChange();
            expandAll();
          }}
        />
        <ControlButton
          label="Collapse all"
          icon={ChevronsDownUp}
          onClick={() => {
            onBulkChange();
            collapseAll();
          }}
        />
      </div>
    </Panel>
  );
}
