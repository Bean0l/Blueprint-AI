import { GenerateRequestSchema, NodeCreatorSchema } from "@/lib/map-schema";
import { eventStreamResponse } from "@/lib/server/event-stream";
import { runFakePipeline } from "@/lib/server/fake-pipeline";
import { runPipeline } from "@/lib/server/pipeline";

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
  const { plan, title } = parsed.data;

  // In development without Bedrock settings, stream the example map so the UI can be built
  // without AWS access. Add ?simulateError=features to test the error state.
  // In production the real agents always run, and missing settings give a friendly error.
  const isDev = process.env.NODE_ENV !== "production";
  if (isDev && !process.env.BEDROCK_MODEL_ID) {
    const simulate = new URL(request.url).searchParams.get("simulateError");
    const failAfter = NodeCreatorSchema.safeParse(simulate).data;
    return eventStreamResponse((send, signal) => runFakePipeline(send, signal, { failAfter }), request.signal);
  }

  return eventStreamResponse(async (send, signal) => {
    await runPipeline(send, signal, { plan, title });
  }, request.signal);
}
