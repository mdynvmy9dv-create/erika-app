import { createHash, timingSafeEqual } from "node:crypto";

export function requireOwner(request: Request): Response | undefined {
  const password = process.env.ERIKA_OWNER_PASSWORD;
  const headers = { "Cache-Control": "private, no-store" };

  if (!password || password.length < 32) {
    return new Response("Private access is not configured", { status: 503, headers });
  }

  const authorization = request.headers.get("authorization") ?? "";
  const expected = "Basic " + Buffer.from(`erika:${password}`, "utf8").toString("base64");
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(authorization), digest(expected))) {
    return new Response("Sign in to Erika", {
      status: 401,
      headers: {
        ...headers,
        "WWW-Authenticate": 'Basic realm="Erika", charset="UTF-8"',
      },
    });
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    const fetchSite = request.headers.get("sec-fetch-site");
    const url = new URL(request.url);
    const host = request.headers.get("host") ?? url.host;
    const allowedOrigin = `${url.protocol}//${host}`;
    if (
      (origin && origin !== allowedOrigin) ||
      (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none")
    ) {
      return new Response("Forbidden", { status: 403, headers });
    }
  }
}
