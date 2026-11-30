import { companionDb } from "@/lib/companion-storage";
import { requireOwner } from "@/lib/owner-auth";
import { parsePhotoConfig } from "@/lib/erika-photo";
import { activatePhotoVersion, photoConfigHistory, savePhotoVersion } from "@/lib/photo-model-config";

export async function GET(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  try {
    return Response.json(await photoConfigHistory(),{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return Response.json({error:"Photo settings are unavailable."},{status:503});
  }
}

export async function PUT(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const data = await request.json().catch(()=>null);
  try {
    const selected = Number.isSafeInteger(data?.activateId) && data.activateId>0 ? data.activateId as number : undefined;
    const historical = selected
      ? (await companionDb<unknown[]>("erika_photo_model_configs?id=eq."+selected+"&select=*"))[0]
      : data;
    const config = parsePhotoConfig(historical);
    const staging=process.env.VERCEL_ENV==="preview" &&
      process.env.SUPABASE_URL?.replace(/\/$/,"")==="https://mvkpgxqpcwsrdiqywohk.supabase.co";
    if (config?.parameters.disable_safety_checker === true && !staging) {
      return Response.json({error:"The provider safety checker must remain enabled."},{status:400});
    }
    if (!config) return Response.json({error:"Enter a model, version, trigger word, label, and valid scalar parameters."},{status:400});
    const key = process.env.REPLICATE_API_TOKEN;
    if (!key) return Response.json({error:"Replicate is unavailable in this environment."},{status:503});
    const model = await fetch("https://api.replicate.com/v1/models/"+config.model+"/versions/"+config.version, {
      headers:{Authorization:"Bearer "+key}, redirect:"error", signal:AbortSignal.timeout(12000),
    });
    if (!model.ok) return Response.json({error:"Replicate could not verify this model version (HTTP "+model.status+")."},{status:422});
    const info = await model.json();
    const schema = info.openapi_schema?.components?.schemas?.Input;
    if (schema?.properties) {
      const unknown = Object.keys(config.parameters).filter(name => !Object.hasOwn(schema.properties,name));
      if (unknown.length) return Response.json({error:"Unsupported generation parameters: "+unknown.join(", ")},{status:400});
    }
    if (selected) {
      await activatePhotoVersion(selected);
      return Response.json({activeId:selected});
    }
    return Response.json({activeId:await savePhotoVersion(config)});
  } catch {
    return Response.json({error:"Could not apply photo settings. Check the version and try again."},{status:503});
  }
}
