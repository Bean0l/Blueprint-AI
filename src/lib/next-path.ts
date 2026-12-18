const DEFAULT_PATH = "/projects";
const BASE = "http://same-site.invalid";

/** Where to go after signing in. Anything that isn't a path on this site becomes /projects. */
export function safeNextPath(next: string | null | undefined): string {
  if (!next?.startsWith("/")) return DEFAULT_PATH;
  try {
    const url = new URL(next, BASE);
    return url.origin === BASE ? `${url.pathname}${url.search}${url.hash}` : DEFAULT_PATH;
  } catch {
    return DEFAULT_PATH;
  }
}

export function signInPath(next: string): string {
  return `/sign-in?next=${encodeURIComponent(next)}`;
}
