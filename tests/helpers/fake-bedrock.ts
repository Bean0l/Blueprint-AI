import type { ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";
import { vi } from "vitest";
import type { ConverseFn } from "@/lib/server/bedrock";

/** A Bedrock reply whose text is `value` as JSON. */
export function jsonReply(value: unknown): ConverseCommandOutput {
  return {
    output: { message: { role: "assistant", content: [{ text: JSON.stringify(value) }] } },
    stopReason: "end_turn",
    usage: { inputTokens: 1000, outputTokens: 400, totalTokens: 1400 },
    metrics: { latencyMs: 1 },
    $metadata: {},
  };
}

/** A fake Converse call that answers with each value in turn. */
export function fakeConverse(...values: unknown[]) {
  return vi.fn<ConverseFn>(async () => jsonReply(values.shift()));
}

/** The feedback text sent with the retry, from a fake Converse call. */
export function retryFeedback(converse: ReturnType<typeof fakeConverse>, call = 1): string {
  return converse.mock.calls[call][0].messages?.at(-1)?.content?.[0].text ?? "";
}

export function stubBedrockEnv(): void {
  vi.stubEnv("BEDROCK_REGION", "us-east-1");
  vi.stubEnv("BEDROCK_MODEL_ID", "test-model");
  vi.spyOn(console, "log").mockImplementation(() => {});
}
