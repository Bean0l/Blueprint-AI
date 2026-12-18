import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StreamEventSchema, type StreamEvent } from "@/lib/map-schema";

const mocks = vi.hoisted(() => ({
  getSignedInUser: vi.fn(),
  claimGeneration: vi.fn(),
  finishGeneration: vi.fn(),
  saveProject: vi.fn(),
}));

vi.mock("@/lib/server/session", () => ({ getSignedInUser: mocks.getSignedInUser }));
vi.mock("@/lib/server/projects", () => ({ saveProject: mocks.saveProject }));
vi.mock("@/lib/server/daily-limit", async (original) => ({
  ...(await original<typeof import("@/lib/server/daily-limit")>()),
  claimGeneration: mocks.claimGeneration,
  finishGeneration: mocks.finishGeneration,
}));

const { POST } = await import("@/app/api/generate/route");

const PLAN = "A web app where people search for a city and see the weather forecast for the week.";
const USER = { id: "user-1", accessToken: "jwt" };

function post(query = ""): Request {
  return new Request(`http://localhost/api/generate${query}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ plan: PLAN, title: "Weather" }),
  });
}

async function readEvents(response: Response): Promise<StreamEvent[]> {
  const text = await response.text();
  return text
    .split("\n\n")
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => StreamEventSchema.parse(JSON.parse(chunk.slice("data: ".length))));
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("AMPLIFY_BACKEND_URL", "http://localhost:3001");
  vi.stubEnv("AMPLIFY_BACKEND_PUBLISHABLE_KEY", "hpk_v1.local");
  vi.stubEnv("BEDROCK_MODEL_ID", "");
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/generate with the backend on", () => {
  it("asks a signed-out user to sign in", async () => {
    mocks.getSignedInUser.mockResolvedValue(null);
    const response = await POST(post());
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Please sign in to continue." });
    expect(mocks.claimGeneration).not.toHaveBeenCalled();
  });

  it("refuses with 429 once the daily limit is reached", async () => {
    mocks.getSignedInUser.mockResolvedValue(USER);
    mocks.claimGeneration.mockResolvedValue({
      allowed: false,
      usage: { used: 5, limit: 5, resetsAt: "2026-12-21T00:00:00.000Z" },
    });
    const response = await POST(post());
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "You've reached today's limit of 5 maps. Try again tomorrow." });
  });

  it("saves the map, sends its saved id and marks the run completed", async () => {
    mocks.getSignedInUser.mockResolvedValue(USER);
    mocks.claimGeneration.mockResolvedValue({ allowed: true, generationId: 7 });
    mocks.saveProject.mockResolvedValue("3f0c9a52-6d1e-4a8b-9c2f-1b2a3c4d5e6f");

    const events = await readEvents(await POST(post()));
    const last = events.at(-1);
    expect(last?.type).toBe("map_complete");
    expect(last?.type === "map_complete" && last.projectId).toBe("3f0c9a52-6d1e-4a8b-9c2f-1b2a3c4d5e6f");

    const [, saved] = mocks.saveProject.mock.calls[0];
    expect(saved).toMatchObject({ ownerId: "user-1", name: "Weather", plan: PLAN });
    expect(mocks.finishGeneration).toHaveBeenCalledWith(expect.anything(), 7, "completed");
  });

  it("gives the try back when the run fails", async () => {
    mocks.getSignedInUser.mockResolvedValue(USER);
    mocks.claimGeneration.mockResolvedValue({ allowed: true, generationId: 8 });

    const events = await readEvents(await POST(post("?simulateError=features")));
    expect(events.at(-1)?.type).toBe("error");
    expect(mocks.saveProject).not.toHaveBeenCalled();
    expect(mocks.finishGeneration).toHaveBeenCalledWith(expect.anything(), 8, "failed");
  });

  it("shows a friendly error when the map can't be saved", async () => {
    mocks.getSignedInUser.mockResolvedValue(USER);
    mocks.claimGeneration.mockResolvedValue({ allowed: true, generationId: 9 });
    mocks.saveProject.mockRejectedValue(new Error("db down"));

    const events = await readEvents(await POST(post()));
    const last = events.at(-1);
    expect(last?.type).toBe("error");
    expect(mocks.finishGeneration).toHaveBeenCalledWith(expect.anything(), 9, "failed");
  });
});
