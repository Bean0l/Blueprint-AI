import { GenerateRequestSchema, NodeCreatorSchema } from "@/lib/map-schema";
import { eventStreamResponse } from "@/lib/server/event-stream";
import { runFakePipeline } from "@/lib/server/fake-pipeline";

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "We couldn't read your request. Please try again." }, { status: 400 });
  }

  const parsed = GenerateRequestSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Please check your plan and try again.";
    return Response.json({ error: message }, { status: 400 });
  }

  // Until the real agents land, stream the example map.
  // In development, add ?simulateError=features to test the error state.
  const simulate = new URL(request.url).searchParams.get("simulateError");
  const failAfter =
    process.env.NODE_ENV !== "production" ? NodeCreatorSchema.safeParse(simulate).data : undefined;

  return eventStreamResponse((send, signal) => runFakePipeline(send, signal, { failAfter }), request.signal);
}
