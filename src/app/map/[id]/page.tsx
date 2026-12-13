import { PagePlaceholder } from "@/components/page-placeholder";

export default async function MapPage({ params }: PageProps<"/map/[id]">) {
  const { id } = await params;
  return <PagePlaceholder title="Your map" description={`Saved map ${id} will show here.`} />;
}
