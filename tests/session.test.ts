import { afterEach, describe, expect, it, vi } from "vitest";
import { authenticate, sessionCookieNames } from "@/lib/server/session";

const config = { url: "https://backend.example.com", publishableKey: "hpk_test" };

function answer(status: number, body: unknown, cookies: string[] = []): Response {
  const headers = new Headers({ "content-type": "application/json" });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(JSON.stringify(body), { status, headers });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("authenticate", () => {
  it("takes the session cookie that has a value, decoded, with the backend's name", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      answer(200, { user: { id: "u1", email: "a@b.co", name: "A" } }, [
        "__Host-amplifygen3.session_token=; Max-Age=0; Path=/; Secure",
        "__Host-amplifygen3.session_token=abc%2Edef; Max-Age=604800; Path=/; Secure; HttpOnly",
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await authenticate(config, "sign-in/email", { email: "a@b.co", password: "secret123" });
    expect(result).toEqual({
      ok: true,
      user: { id: "u1", email: "a@b.co", name: "A" },
      cookie: {
        name: "__Host-amplifygen3.session_token",
        value: "abc.def",
        options: { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 604800 },
      },
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://backend.example.com/auth/sign-in/email");
    expect(new Headers(init.headers).get("origin")).toBe("https://backend.example.com");
    expect(new Headers(init.headers).get("apikey")).toBe("hpk_test");
  });

  it("uses the plain local cookie name without Secure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(answer(200, { user: { id: "u1" } }, ["amplifygen3.session_token=tok; Path=/"])),
    );
    const result = await authenticate(config, "sign-up/email", { email: "a@b.co", password: "x", name: "a" });
    expect(result.ok && result.cookie.options.secure).toBe(false);
    expect(result.ok && result.cookie.name).toBe("amplifygen3.session_token");
  });

  it("returns the backend's error code", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(answer(401, { code: "INVALID_EMAIL_OR_PASSWORD" })));
    expect(await authenticate(config, "sign-in/email", { email: "a@b.co", password: "x" })).toEqual({
      ok: false,
      status: 401,
      code: "INVALID_EMAIL_OR_PASSWORD",
    });
  });

  it("reports an unreachable backend without throwing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    expect(await authenticate(config, "sign-in/email", { email: "a@b.co", password: "x" })).toEqual({
      ok: false,
      status: 0,
      code: "UNREACHABLE",
    });
  });
});

describe("sessionCookieNames", () => {
  it("finds the backend's session cookies in a request", () => {
    const request = new Request("http://localhost/", {
      headers: { cookie: "theme=dark; __Host-amplifygen3.session_token=abc; amplifygen3.session_token=def" },
    });
    expect(sessionCookieNames(request)).toEqual(["__Host-amplifygen3.session_token", "amplifygen3.session_token"]);
  });
});
