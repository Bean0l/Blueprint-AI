import type { ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AgentError } from "@/lib/server/agent-error";
import { callAgent, type ConverseFn } from "@/lib/server/bedrock";
import { extractJson } from "@/lib/server/json-reply";

const schema = z.object({ name: z.string(), count: z.number().int() });

function reply(text: string, stopReason: ConverseCommandOutput["stopReason"] = "end_turn"): ConverseCommandOutput {
  return {
    output: { message: { role: "assistant", content: [{ text }] } },
    stopReason,
    usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 },
    metrics: { latencyMs: 1 },
    $metadata: {},
  };
}

function fakeConverse(...replies: ConverseCommandOutput[]) {
  return vi.fn<ConverseFn>(async () => {
    const next = replies.shift();
    if (!next) throw new Error("no more replies");
    return next;
  });
}

const base = { name: "test", systemPrompt: "Return JSON.", userContent: "plan", schema };

beforeEach(() => {
  vi.stubEnv("BEDROCK_REGION", "us-east-1");
  vi.stubEnv("BEDROCK_MODEL_ID", "test-model");
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("extractJson", () => {
  it("reads plain JSON, fenced JSON and JSON with a sentence around it", () => {
    expect(extractJson('{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ ok: true, value: { a: 1 } });
    expect(extractJson('Here it is: {"a":1} hope it helps')).toEqual({ ok: true, value: { a: 1 } });
  });

  it("reports text with no JSON", () => {
    expect(extractJson("sorry, I can't").ok).toBe(false);
  });
});

describe("callAgent", () => {
  it("returns validated data on the first try", async () => {
    const converse = fakeConverse(reply('{"name":"a","count":2}'));
    const result = await callAgent({ ...base, converse });
    expect(result.data).toEqual({ name: "a", count: 2 });
    expect(result.attempts).toBe(1);
    expect(converse.mock.calls[0][0].inferenceConfig?.maxTokens).toBeGreaterThan(0);
  });

  it("retries once with the validation problems and adds up tokens", async () => {
    const converse = fakeConverse(reply('{"name":"a","count":"two"}'), reply('{"name":"a","count":2}'));
    const result = await callAgent({ ...base, converse });
    expect(result.attempts).toBe(2);
    expect(result.usage).toEqual({ inputTokens: 200, outputTokens: 40 });

    const retryMessages = converse.mock.calls[1][0].messages ?? [];
    expect(retryMessages).toHaveLength(3);
    expect(retryMessages[2].content?.[0].text).toContain("count");
  });

  it("retries when the reply was cut off", async () => {
    const converse = fakeConverse(reply('{"name":"a",', "max_tokens"), reply('{"name":"a","count":1}'));
    const result = await callAgent({ ...base, converse });
    expect(result.attempts).toBe(2);
  });

  it("gives up with a friendly, retryable error after two bad replies", async () => {
    const converse = fakeConverse(reply("not json"), reply('{"name":1}'));
    const error = await callAgent({ ...base, converse }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AgentError);
    expect((error as AgentError).retryable).toBe(true);
    expect(converse).toHaveBeenCalledTimes(2);
  });

  it("maps throttling to a retryable error and access problems to a non-retryable one", async () => {
    const fail = (name: string) =>
      vi.fn<ConverseFn>(async () => {
        throw Object.assign(new Error("raw aws message"), { name });
      });

    const busy = await callAgent({ ...base, converse: fail("ThrottlingException") }).catch((e: unknown) => e);
    expect(busy).toBeInstanceOf(AgentError);
    expect((busy as AgentError).retryable).toBe(true);

    const denied = await callAgent({ ...base, converse: fail("AccessDeniedException") }).catch((e: unknown) => e);
    expect((denied as AgentError).retryable).toBe(false);
    expect((denied as AgentError).message).not.toContain("raw aws message");
  });

  it("fails with a friendly error when Bedrock isn't configured", async () => {
    vi.stubEnv("BEDROCK_MODEL_ID", "");
    const error = await callAgent({ ...base, converse: fakeConverse() }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AgentError);
  });
});
