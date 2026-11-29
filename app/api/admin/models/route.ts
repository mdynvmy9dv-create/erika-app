import { requireOwner } from "@/lib/owner-auth";
import { selections, saveSelection, providerOptions, tasks, validSelection } from "@/lib/model-router";

export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  try {
    return Response.json({ routes: await selections(), providers: providerOptions() }, {headers:{"Cache-Control":"no-store"}});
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
  try {
    await saveSelection(task, body);
    return Response.json({saved:true});
  } catch {
    return Response.json({error:"Model settings could not be saved. Check the database migration."}, {status:503});
  }
}
