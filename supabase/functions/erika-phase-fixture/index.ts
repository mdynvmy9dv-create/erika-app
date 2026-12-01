const project = "https://mvkpgxqpcwsrdiqywohk.supabase.co";
const endpoint = "/erika-phase-fixture";
const schema = "erika_phase_fixture";
const tokenHash = "__FIXTURE_TOKEN_SHA256__";
const encoder = new TextEncoder();

async function authorized(req: Request) {
  const value = req.headers.get("x-erika-fixture-gateway") ?? "";
  if (!/^[a-f0-9]{64}$/.test(value)) return false;
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  const actual = new Uint8Array(digest);
  const expected = tokenHash.match(/.{2}/g)?.map(value => parseInt(value, 16)) ?? [];
  return actual.reduce((difference, byte, i) => difference | (byte ^ expected[i]), actual.length ^ expected.length) === 0;
}

function db(path: string, key: string, options: RequestInit = {}) {
  return fetch(project + "/rest/v1/" + path, {
    ...options, redirect: "error",
    headers: {...options.headers, apikey: key, Authorization: "Bearer " + key,
      "Content-Profile": schema, "Accept-Profile": schema, "Content-Type": "application/json"},
  });
}

Deno.serve(async request => {
  if (!(await authorized(request))) return new Response(null, {status: 401});
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!key || Deno.env.get("SUPABASE_URL") !== project) return new Response(null, {status: 503});
  const url = new URL(request.url);
  const path = url.pathname.split(endpoint).at(-1);
  if (request.method === "POST" && path === "/grok/chat/completions") {
    const eventId = request.headers.get("x-erika-fixture-reservation") ?? "";
    const body = await request.text();
    const input = JSON.parse(body);
    if (!/^(grok-direct|social-thread):[a-f0-9-]{36}:[a-f0-9-]+$/.test(eventId) ||
        input.model !== "grok-4.3" || !Array.isArray(input.messages) ||
        !Number.isInteger(input.max_tokens) || input.max_tokens < 1 || input.max_tokens > 220 ||
        encoder.encode(body).byteLength > 13500) return new Response(null, {status: 400});
    const providerKey = Deno.env.get("XAI_API_KEY");
    if (!providerKey) return new Response(null, {status: 503});
    const acquired = await db("rpc/erika_claim_fixture_inference", key, {method: "POST",
      body: JSON.stringify({event_id: eventId,
        requested_ticks: Math.ceil((encoder.encode(JSON.stringify(input.messages)).byteLength +
          64 * input.messages.length + 256) * 15625 + input.max_tokens * 31250)})});
    if (!acquired.ok || await acquired.json() !== true) return new Response(null, {status: 429});
    const started = performance.now();
    const response = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
      headers: {"Content-Type": "application/json", Authorization: "Bearer " + providerKey}, body,
    });
    const payload = await response.arrayBuffer();
    return new Response(payload, {status: response.status, headers: {"Content-Type": "application/json",
      "X-Erika-Upstream-Provider-Ms": String(Math.round(performance.now() - started))}});
  }
  const match = path?.match(/^\/rest\/v1\/((?:rpc\/)?[a-z_]+)$/);
  if (!match || !["GET", "POST", "PATCH"].includes(request.method) ||
      match[1] === "rpc/erika_claim_fixture_inference") return new Response(null, {status: 404});
  const prefer = request.headers.get("prefer");
  const response = await db(match[1] + url.search, key, {
    method: request.method, ...(prefer ? {headers: {Prefer: prefer}} : {}),
    ...(request.method === "GET" ? {} : {body: await request.text()}),
  });
  return new Response(response.status === 204 ? null : response.body, {status: response.status,
    headers: {"Content-Type": "application/json", "Cache-Control": "no-store"}});
});
