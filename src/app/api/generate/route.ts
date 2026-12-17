import { GenerateRequestSchema, NodeCreatorSchema, type ProjectMap } from "@/lib/map-schema";
import { jsonError, NOT_SET_UP, requireUser, STORAGE_FAILED } from "@/lib/server/api";
import { backendConfig } from "@/lib/server/backend";
import { claimGeneration, finishGeneration, limitReachedMessage } from "@/lib/server/daily-limit";
import { eventStreamResponse, type SendEvent } from "@/lib/server/event-stream";
import { runFakePipeline } from "@/lib/server/fake-pipeline";
import { runPipeline } from "@/lib/server/pipeline";
import { saveProject } from "@/lib/server/projects";

export const dynamic = "force-dynamic";

type Save = (map: ProjectMap) => Promise<string>;

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("We couldn't read your request. Please try again.", 400);
  }

  const parsed = GenerateRequestSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Please check your plan and try again.";
    return jsonError(message, 400);
  }
  const { plan, title } = parsed.data;

  const isDev = process.env.NODE_ENV !== "production";

  // In development without Bedrock settings, stream the example map so the UI can be built
  // without AWS access. Add ?simulateError=features to test the error state.
  // In production the real agents always run, and missing settings give a friendly error.
  const run = (send: SendEvent, signal: AbortSignal, save?: Save): Promise<unknown> => {
    if (isDev && !process.env.BEDROCK_MODEL_ID) {
      const simulate = new URL(request.url).searchParams.get("simulateError");
      const failAfter = NodeCreatorSchema.safeParse(simulate).data;
      return runFakePipeline(send, signal, { failAfter, save });
    }
    return runPipeline(send, signal, { plan, title, save });
  };

  // Development without the local backend: no sign-in, nothing is saved.
  if (!backendConfig()) {
    if (!isDev) return jsonError(NOT_SET_UP, 503);
    return eventStreamResponse((send, signal) => run(send, signal).then(() => undefined), request.signal);
  }

  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const { config, user } = auth;

  let generationId: number;
  try {
    const claim = await claimGeneration(config, user.id);
    if (!claim.allowed) return jsonError(limitReachedMessage(claim.usage.limit), 429);
    generationId = claim.generationId;
  } catch (error) {
    console.error("claim generation failed", error);
    return jsonError(STORAGE_FAILED, 503);
  }

  const save: Save = (map) => saveProject(config, { ownerId: user.id, name: title ?? map.project.name, plan, map });

  return eventStreamResponse(async (send, signal) => {
    try {
      await run(send, signal, save);
      await finishGeneration(config, generationId, "completed");
    } catch (error) {
      // A failed run gives the user their try back. Leaving the page still counts,
      // because the AI calls already made are paid for.
      if (!signal.aborted) await finishGeneration(config, generationId, "failed");
      throw error;
    }
  }, request.signal);
}
