import { notFound } from "next/navigation";
import { EXAMPLE_NAMES, isExampleName } from "@/lib/examples";
import { ExampleMap } from "./ExampleMap";

export const dynamicParams = false;

export function generateStaticParams() {
  return EXAMPLE_NAMES.map((name) => ({ name }));
}

export default async function ExamplePage({ params }: PageProps<"/examples/[name]">) {
  const { name } = await params;
  if (!isExampleName(name)) notFound();
  return <ExampleMap name={name} />;
}
