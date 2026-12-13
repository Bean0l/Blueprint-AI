import Link from "next/link";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">Blueprint AI</h1>
      <p className="max-w-lg text-lg text-muted-foreground">
        Paste a project plan and get an interactive map of how all the pieces fit together.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link
          href="/new"
          className="rounded-full bg-primary px-5 py-2.5 font-medium text-primary-foreground"
        >
          Map your plan
        </Link>
        <Link href="/examples/weather-app" className="rounded-full border px-5 py-2.5 font-medium">
          Try an example
        </Link>
      </div>
    </main>
  );
}
