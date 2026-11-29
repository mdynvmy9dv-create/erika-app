import {companionDb} from "@/lib/companion-storage";
import {stagingGrok,supportedStagingText} from "@/lib/grok-staging";
import { requireOwner } from "@/lib/owner-auth";
import { checkGrokCredential,selections, saveSelection, providerOptions, tasks, validSelection } from "@/lib/model-router";

export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  try {
    if (new URL(req.url).searchParams.get("check")==="grok") {
      return Response.json(await checkGrokCredential(),{headers:{"Cache-Control":"private, no-store"}});
    }
    const [routes,history]=await Promise.all([selections(),
      companionDb<unknown[]>("erika_model_route_history?select=id,task,provider,model,replaced_at&order=id.desc&limit=16").catch(()=>[])]);
    return Response.json({routes,history,providers:providerOptions(),recommendedGrok:stagingGrok},{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return Response.json({error:"Could not load model settings"}, {status:503});
  }
}
export async function PUT(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  const task = body?.task;
  if (!body || !tasks.includes(task) || !validSelection(body)) return Response.json({error:"Invalid selection"}, {status:400});
  if (!providerOptions().some(p => p.id === body.provider && p.available)) return Response.json({error:"Configure this provider on the server first"}, {status:400});
  if (body.provider==="xai" && !supportedStagingText(body)) return Response.json({error:"Use the budgeted Grok 4.3 route."},{status:400});
  try {
    if (body.provider==="xai" && !(await checkGrokCredential()).available) {
      return Response.json({error:"Grok 4.3 could not be verified for this environment."},{status:409});
    }
    await saveSelection(task, body);
    return Response.json({saved:true});
  } catch {
    return Response.json({error:"Model settings could not be saved. Check the database migration."}, {status:503});
  }
}
