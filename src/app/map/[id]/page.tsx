import type { Metadata } from "next";
import { SavedMap } from "@/components/projects/SavedMap";

export const metadata: Metadata = { title: "Your map | Blueprint AI" };

export default async function MapPage({ params }: PageProps<"/map/[id]">) {
  const { id } = await params;
  return <SavedMap key={id} id={id} />;
}
