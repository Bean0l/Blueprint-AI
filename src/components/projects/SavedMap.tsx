"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MapCanvas } from "@/components/map/MapCanvas";
import { fetchProject } from "@/lib/api-client";
import { signInPath } from "@/lib/next-path";
import { useMapStore } from "@/store/map-store";
import { useSessionStore } from "@/store/session-store";

type State = { status: "loading" } | { status: "error"; title: string; message: string } | { status: "ready"; name: string };

/** Loads one saved map in the browser and shows it full screen. */
export function SavedMap({ id }: { id: string }) {
  const router = useRouter();
  const loadMap = useMapStore((s) => s.loadMap);
  const setUser = useSessionStore((s) => s.setUser);
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    void fetchProject(id).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        loadMap(result.data.map);
        setState({ status: "ready", name: result.data.name });
      } else if (result.status === 401) {
        setUser(null);
        router.replace(signInPath(`/map/${encodeURIComponent(id)}`));
      } else {
        const title = result.status === 404 ? "We couldn't find this map" : "We couldn't open this map";
        setState({ status: "error", title, message: result.message });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [id, loadMap, router, setUser]);

  if (state.status === "error") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">{state.title}</h1>
        <p className="max-w-md text-muted-foreground">{state.message}</p>
        <Link href="/projects" className="text-sm underline underline-offset-4">
          Back to your projects
        </Link>
      </main>
    );
  }

  if (state.status === "loading") {
    return (
      <main className="flex flex-1 items-center justify-center p-8 text-muted-foreground" aria-busy="true">
        Loading your map...
      </main>
    );
  }

  return (
    <main className="flex h-[calc(100dvh-3.5rem)] w-full flex-col">
      <h1 className="truncate px-4 py-3 text-lg font-semibold tracking-tight sm:px-6">{state.name}</h1>
      <div className="min-h-0 flex-1">
        <MapCanvas />
      </div>
    </main>
  );
}
