import { notFound } from "next/navigation";
import { PagePlaceholder } from "@/components/page-placeholder";
import { EXAMPLE_NAMES, isExampleName } from "@/lib/examples";

export const dynamicParams = false;

export function generateStaticParams() {
  return EXAMPLE_NAMES.map((name) => ({ name }));
}

export default async function ExamplePage({ params }: PageProps<"/examples/[name]">) {
  const { name } = await params;
  if (!isExampleName(name)) notFound();
  return <PagePlaceholder title="Example map" description={`The ${name} example will show here.`} />;
}
