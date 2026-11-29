import { selections } from "../../../lib/model-router.ts";
import { advanceLife } from "../../../lib/life-engine.ts";

Deno.serve(async request => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const proof = request.headers.get("x-erika-scheduler") ?? "";
  if (!/^[a-f0-9]{64}$/.test(proof)) return new Response(null, { status: 401 });
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    return Response.json({ status: "credentials_required" }, { status: 503 });
  }
  try {
    const auth = await fetch(url + "/rest/v1/rpc/erika_validate_scheduler", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ proof }),
    });
    if (!auth.ok || await auth.json() !== true) return new Response(null, { status: 401 });
    if (!Deno.env.get("OPENAI_API_KEY")) {
      console.error("Erika scheduled worker is missing its model credential.");
      return Response.json({ status: "credentials_required" }, { status: 503 });
    }
    const routes = await selections();
    const supported = [routes.background, routes.social, routes.memory].every(
      ({ provider, model }) => provider === "openai" && model === "gpt-4o-mini"
    );
    if (!supported) {
      console.error("Erika scheduled worker has an unbudgeted model selection.");
      return Response.json({ status: "model_budget_required" }, { status: 409 });
    }
    const result = await advanceLife(new Date(), { provider: "openai", model: "gpt-4o-mini" });
    console.log(JSON.stringify({ worker: "erika-life", ...result }));
    return Response.json(result);
  } catch {
    console.error("Erika scheduled run failed. Check worker attempt status.");
    return Response.json({ error: "Life worker failed" }, { status: 503 });
  }
});
