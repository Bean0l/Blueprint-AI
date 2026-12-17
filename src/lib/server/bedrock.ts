import {
  BedrockRuntimeClient,
  BedrockRuntimeServiceException,
  ConverseCommand,
  type ConverseCommandInput,
  type ConverseCommandOutput,
  type Message,
} from "@aws-sdk/client-bedrock-runtime";
import type { z } from "zod";
import { AgentError } from "@/lib/server/agent-error";
import { extractJson, formatIssues } from "@/lib/server/json-reply";

/** Sends one Converse request. Swappable so tests don't call AWS. */
export type ConverseFn = (input: ConverseCommandInput, signal?: AbortSignal) => Promise<ConverseCommandOutput>;

export interface CallAgentOptions<T> {
  /** Name used in logs, like "architecture". */
  name: string;
  systemPrompt: string;
  userContent: string;
  schema: z.ZodType<T>;
  /** Output cap. Always set explicitly so Bedrock doesn't reserve the model maximum. */
  maxTokens?: number;
  signal?: AbortSignal;
  converse?: ConverseFn;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface CallAgentResult<T> {
  data: T;
  usage: TokenUsage;
  attempts: number;
}

const DEFAULT_MAX_TOKENS = 4096;
const MAX_ATTEMPTS = 2;

let client: BedrockRuntimeClient | undefined;

function getClient(): BedrockRuntimeClient {
  // Credentials come from the default chain: a local AWS profile in dev,
  // the Amplify compute role when deployed. No keys in code or env vars.
  client ??= new BedrockRuntimeClient({
    region: process.env.BEDROCK_REGION,
    maxAttempts: 5,
    retryMode: "adaptive",
  });
  return client;
}

const defaultConverse: ConverseFn = (input, signal) =>
  getClient().send(new ConverseCommand(input), { abortSignal: signal });

function getModelId(): string {
  const modelId = process.env.BEDROCK_MODEL_ID;
  if (!modelId || !process.env.BEDROCK_REGION) {
    throw new AgentError("Map generation isn't set up yet. Please try again later.", false, {
      cause: "BEDROCK_MODEL_ID or BEDROCK_REGION is not set",
    });
  }
  return modelId;
}

/**
 * Calls one agent: sends the prompt, pulls the JSON out of the reply and validates it.
 * If the reply is not valid, asks the model once more with the exact problems listed.
 */
export async function callAgent<T>(options: CallAgentOptions<T>): Promise<CallAgentResult<T>> {
  const { name, systemPrompt, userContent, schema, signal } = options;
  const converse = options.converse ?? defaultConverse;
  const modelId = getModelId();
  const maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;

  const messages: Message[] = [{ role: "user", content: [{ text: userContent }] }];
  const usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
  let lastProblem = "";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    signal?.throwIfAborted();
    const started = Date.now();
    let response: ConverseCommandOutput;
    try {
      response = await converse(
        {
          modelId,
          system: [{ text: systemPrompt }],
          messages,
          inferenceConfig: { maxTokens },
        },
        signal,
      );
    } catch (error) {
      throw toAgentError(error, name);
    }

    usage.inputTokens += response.usage?.inputTokens ?? 0;
    usage.outputTokens += response.usage?.outputTokens ?? 0;
    console.log(
      JSON.stringify({
        event: "bedrock_call",
        agent: name,
        attempt,
        inputTokens: response.usage?.inputTokens ?? 0,
        outputTokens: response.usage?.outputTokens ?? 0,
        stopReason: response.stopReason,
        ms: Date.now() - started,
      }),
    );

    const reply = (response.output?.message?.content ?? [])
      .map((block) => block.text ?? "")
      .join("")
      .trim();

    let retryNote: string;
    if (response.stopReason === "max_tokens") {
      lastProblem = "reply was cut off at the token limit";
      retryNote = "Your reply was cut off because it was too long. Return the same JSON, but keep every text field shorter.";
    } else {
      const parsed = extractJson(reply);
      if (!parsed.ok) {
        lastProblem = parsed.problem;
        retryNote = `Your reply was not valid JSON (${parsed.problem}). Return only the JSON object, with no other text.`;
      } else {
        const result = schema.safeParse(parsed.value);
        if (result.success) {
          return { data: result.data, usage, attempts: attempt };
        }
        lastProblem = formatIssues(result.error.issues);
        retryNote = `Your JSON did not match the required format. Fix these problems and return the full corrected JSON only:\n${lastProblem}`;
      }
    }

    console.log(JSON.stringify({ event: "bedrock_invalid_reply", agent: name, attempt, problem: lastProblem.slice(0, 1000) }));
    messages.push({ role: "assistant", content: [{ text: reply || "(empty reply)" }] });
    messages.push({ role: "user", content: [{ text: retryNote }] });
  }

  throw new AgentError("The AI returned a map we couldn't read. Please try again.", true, {
    cause: `${name} agent output invalid after ${MAX_ATTEMPTS} attempts: ${lastProblem}`,
  });
}

const RETRYABLE_ERRORS = new Set([
  "ThrottlingException",
  "ServiceUnavailableException",
  "ModelTimeoutException",
  "ModelNotReadyException",
  "InternalServerException",
  "ModelErrorException",
  "ServiceQuotaExceededException",
]);

function toAgentError(error: unknown, agent: string): Error {
  if (error instanceof AgentError) return error;
  if (error instanceof Error && error.name === "AbortError") return error;

  const name = error instanceof BedrockRuntimeServiceException || error instanceof Error ? error.name : "UnknownError";
  const detail = `${agent} agent Bedrock call failed: ${name}${error instanceof Error ? `: ${error.message}` : ""}`;

  if (RETRYABLE_ERRORS.has(name)) {
    return new AgentError("Our AI is busy right now. Please try again in a minute.", true, { cause: detail });
  }
  // Access, model id and request-shape errors are our setup problems, not the user's.
  return new AgentError("Map generation isn't working right now. Please try again later.", false, { cause: detail });
}
