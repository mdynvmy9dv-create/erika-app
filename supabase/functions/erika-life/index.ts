import { resolveDeferredReply } from "../../../lib/deferred-reply.ts";
import { ERIKA_PHOTO_VERSION } from "../../../lib/erika-photo.ts";
import {deliverLife,setupPushKeys} from "./delivery.ts";
import {companionRpc} from "../../../lib/companion-storage.ts";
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
    const command = await request.json().catch(() => null);
    if (command?.check === "setup_push") {
      const ready = await setupPushKeys();
      return Response.json({status:ready ? "push_ready" : "push_setup_failed"},{status:ready ? 200 : 503});
    }
    if (command?.check === "photo_provider") {
      const token = Deno.env.get("REPLICATE_API_TOKEN")?.trim();
      if (!token) return Response.json({status:"photo_credentials_required"},{status:503});
      if (!/^r8_[A-Za-z0-9]+$/.test(token)) return Response.json({status:"photo_token_format"},{status:503});
      const provider = await fetch("https://api.replicate.com/v1/models/mdynvmy9dv-create/erikafinal/versions/" + ERIKA_PHOTO_VERSION, {
        headers: { Authorization: "Bearer " + token }, redirect: "error", signal: AbortSignal.timeout(10000),
      });
      return Response.json({ status: provider.ok ? "photo_provider_ok" : "photo_provider_error", providerStatus: provider.status }, {
        status: provider.ok ? 200 : 503,
      });
    }
    if (command?.check === "provider") {
      const provider = await fetch("https://api.openai.com/v1/models/gpt-4o-mini", {
        headers: { Authorization: "Bearer " + Deno.env.get("OPENAI_API_KEY") },
        redirect: "error", signal: AbortSignal.timeout(10000),
      });
      return Response.json({ status: provider.ok ? "provider_ok" : "provider_error", providerStatus: provider.status }, {
        status: provider.ok ? 200 : 503,
      });
    }
    const routes = await selections();
    const supported = [routes.background, routes.social, routes.memory].every(
      ({ provider, model }) => provider === "openai" && model === "gpt-4o-mini"
    );
    if (!supported) {
      console.error("Erika scheduled worker has an unbudgeted model selection.");
      return Response.json({ status: "model_budget_required" }, { status: 409 });
    }
    const allowed = { provider: "openai", model: "gpt-4o-mini" };
    const deferred = resolveDeferredReply(new Date(), allowed).catch(() => "unavailable");
    const result = await advanceLife(new Date(), allowed,
      (day,task,lease) => companionRpc<boolean>("erika_reserve_budget", {event_id:day+":"+task+":"+lease,amount:1}));
    if (result.status === "done") await deliverLife(result.day);
    const followUp = await deferred;
    console.log(JSON.stringify({worker:"erika-deferred",status:followUp}));
    console.log(JSON.stringify({ worker: "erika-life", ...result }));
    return Response.json(result);
  } catch {
    console.error("Erika scheduled run failed. Check worker attempt status.");
    return Response.json({ error: "Life worker failed" }, { status: 503 });
  }
});
