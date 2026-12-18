import type { Metadata } from "next";
import { ProjectList } from "@/components/projects/ProjectList";

export const metadata: Metadata = { title: "Your projects | Blueprint AI" };

export default function ProjectsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Your projects</h1>
      <ProjectList />
    </main>
  );
}
