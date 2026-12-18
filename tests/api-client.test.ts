import { afterEach, describe, expect, it, vi } from "vitest";
import { API_MESSAGES, deleteProject, fetchProject, fetchProjects, fetchSessionUser, signIn, signOut } from "@/lib/api-client";

function mockFetch(reply: () => Promise<Response>) {
  const fn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(reply);
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

const summary = { id: "p1", name: "Weather App", createdAt: "2026-12-18T15:00:00.000Z", nodeCount: 19 };

describe("api client", () => {
  it("returns the saved maps", async () => {
    mockFetch(async () => Response.json([summary]));
    expect(await fetchProjects()).toEqual({ ok: true, data: [summary] });
  });

  it("passes on the server's friendly message and status", async () => {
    mockFetch(async () => Response.json({ error: "Please sign in to continue." }, { status: 401 }));
    expect(await fetchProjects()).toEqual({ ok: false, status: 401, message: "Please sign in to continue." });
  });

  it("never shows a raw error page", async () => {
    mockFetch(async () => new Response("<html>TypeError</html>", { status: 500 }));
    expect(await fetchProjects()).toEqual({ ok: false, status: 500, message: API_MESSAGES.server });
  });

  it("reports an answer that doesn't match the schema", async () => {
    mockFetch(async () => Response.json({ ...summary, plan: "x", map: { nodes: "broken" } }));
    expect(await fetchProject("p1")).toMatchObject({ ok: false, message: API_MESSAGES.server });
  });

  it("reports a network failure with status 0", async () => {
    mockFetch(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await fetchProjects()).toEqual({ ok: false, status: 0, message: API_MESSAGES.network });
  });

  it("escapes the id and accepts an empty 204 answer", async () => {
    const fn = mockFetch(async () => new Response(null, { status: 204 }));
    expect(await deleteProject("a/b")).toEqual({ ok: true, data: null });
    expect(fn.mock.calls[0][0]).toBe("/api/projects/a%2Fb");
    expect(fn.mock.calls[0][1]?.method).toBe("DELETE");
    expect(await signOut()).toEqual({ ok: true, data: null });
  });

  it("posts sign-in details as JSON", async () => {
    const fn = mockFetch(async () => Response.json({ user: { id: "u1" } }));
    const details = { email: "a@example.com", password: "password1" };
    expect(await signIn(details)).toEqual({ ok: true, data: { user: { id: "u1" } } });
    expect(JSON.parse(String(fn.mock.calls[0][1]?.body))).toEqual(details);
  });

  it("treats a failed session check as signed out", async () => {
    mockFetch(async () => new Response(null, { status: 500 }));
    expect(await fetchSessionUser()).toBeNull();
  });
});
