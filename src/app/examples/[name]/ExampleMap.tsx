"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MapCanvas } from "@/components/map/MapCanvas";
import { ProjectMapSchema } from "@/lib/map-schema";
import { useMapStore } from "@/store/map-store";

type Status = "loading" | "ready" | "error";

/** Fetches an example map in the browser, checks it and shows it full screen. */
export function ExampleMap({ name }: { name: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const loadMap = useMapStore((s) => s.loadMap);

  useEffect(() => {
    let cancelled = false;
    fetch(`/examples/${name}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`Status ${res.status}`);
        return res.json() as Promise<unknown>;
      })
      .then((json) => {
        if (cancelled) return;
        const parsed = ProjectMapSchema.safeParse(json);
        if (!parsed.success) {
          setStatus("error");
          return;
        }
        loadMap(parsed.data);
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [name, loadMap]);

  if (status === "error") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">We couldn&apos;t open this example</h1>
        <p className="max-w-md text-muted-foreground">Please refresh the page or try again in a moment.</p>
        <Link href="/" className="text-sm underline underline-offset-4">
          Back to home
        </Link>
      </main>
    );
  }

  if (status === "loading") {
    return (
      <main className="flex flex-1 items-center justify-center p-8 text-muted-foreground" aria-busy="true">
        Loading the map...
      </main>
    );
  }

  return (
    <main className="h-[calc(100dvh-3.5rem)] w-full">
      <MapCanvas />
    </main>
  );
}
