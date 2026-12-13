export function notImplemented(): Response {
  return Response.json({ error: "This feature isn't available yet." }, { status: 501 });
}
