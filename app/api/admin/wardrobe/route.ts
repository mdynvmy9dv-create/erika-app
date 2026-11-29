import {requireOwner} from "@/lib/owner-auth";
import {readCloset, recentOutfits, resolveOutfit, reviseCloset} from "@/lib/wardrobe-store";
import {lifeWindow} from "@/lib/life-schedule";
import {occasions, parseCloset} from "@/lib/wardrobe";

export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  try {
    const [row, history] = await Promise.all([readCloset(), recentOutfits()]);
    return Response.json(row ? {...row,history} : null, {headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return Response.json({error:"Wardrobe unavailable."}, {status:503});
  }
}

export async function PUT(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  let body;
  try {
    const raw = await req.text();
    if (raw.length > 300_000) throw Error("Wardrobe is too large.");
    body = JSON.parse(raw);
    if (body?.action === "change") {
      if (!occasions.includes(body.occasion) || !["","warm","cool","wet"].includes(body.weather)) {
        throw Error("Select a valid occasion and weather.");
      }
    } else {
      if (!Number.isSafeInteger(body?.revision) || body.revision < 0) throw Error("Missing wardrobe revision.");
      body.catalog = parseCloset(body.catalog);
    }
  } catch (error) {
    return Response.json({error:error instanceof Error ? error.message : "Invalid wardrobe."}, {status:400});
  }
  try {
    if (body.action === "change") {
      const outfit = await resolveOutfit(lifeWindow(new Date()).day, body.occasion, body.weather, true);
      return Response.json({outfit});
    }
    const updated = await reviseCloset(body.revision, {catalog:body.catalog});
    return updated ? Response.json(updated) :
      Response.json({error:"The wardrobe changed. Reload before saving."}, {status:409});
  } catch {
    return Response.json({error:"Unable to save wardrobe."}, {status:503});
  }
}
