import {requireOwner} from "@/lib/owner-auth";
import {companionDb} from "@/lib/companion-storage";
import {readErikaScene,readSocialScene} from "@/lib/character-scene";
import {isPhotoThread} from "@/lib/requested-photos";
import {engineRevisions,previewPhotograph,validateEngineRevision,type EngineRevision} from "@/lib/photography/studio";
import {defaultProfiles,parseEngineConfig} from "@/lib/photography/profiles";
import {parseGrokPhotoScene} from "@/lib/photography/scene";

const headers={"Cache-Control":"private, no-store"};
function guard(request:Request) {
  return requireOwner(request) ?? (process.env.VERCEL_ENV!=="preview" ||
    process.env.SUPABASE_URL?.replace(/\/$/,"")!=="https://mvkpgxqpcwsrdiqywohk.supabase.co"
    ? new Response(null,{status:404,headers}) : undefined);
}
function fail(error:string,status:number) {return Response.json({error},{status,headers});}

export async function GET(request:Request) {
  const denied=guard(request);if (denied) return denied;
  try {return Response.json({...await engineRevisions(),profiles:defaultProfiles},{headers});}
  catch {return fail("Photography profiles are unavailable.",503);}
}

export async function POST(request:Request) {
  const denied=guard(request);if (denied) return denied;
  const input=await request.json().catch(()=>null);
  const config=parseEngineConfig(input?.config ?? {});
  if (!config) return fail("Enter valid photography profile overrides.",400);
  try {
    if (input?.mode==="save") {
      const label=typeof input.label==="string" ? input.label.trim() : "";
      if (!label || label.length>100) return fail("Name the draft.",400);
      const [revision]=await companionDb<EngineRevision[]>("erika_photography_engine_revisions",{method:"POST",
        headers:{Prefer:"return=representation"},body:JSON.stringify({label,config})});
      return Response.json({revision},{status:201,headers});
    }
    if (input?.mode==="activate") {
      const id=input.id;
      if (input.confirm!==true || !(id===null || Number.isSafeInteger(id)&&id>0)) return fail("Confirm the requested activation.",400);
      if (id!==null) {
        const [revision]=await companionDb<EngineRevision[]>("erika_photography_engine_revisions?id=eq."+id+"&select=*");
        if (!revision || !parseEngineConfig(revision.config)) return fail("Photography revision unavailable.",409);
        const token=process.env.REPLICATE_API_TOKEN;
        if (!token) return fail("Replicate schema access is unavailable.",503);
        try {await validateEngineRevision(revision.config,token);}
        catch {return fail("The selected revision contains settings unsupported by an approved model.",409);}
      }
      await companionDb("erika_photography_engine_state?id=eq.1",{method:"PATCH",body:JSON.stringify({active_revision:id})});
      return Response.json({activeId:id},{headers});
    }
    if (input?.mode!=="preview" || !isPhotoThread(input.character) || typeof input.request!=="string" || input.request.length>1200) {
      return fail("Choose an identity and enter a request up to 1,200 characters.",400);
    }
    const ownerRequest=input.request.trim();
    const character=input.character;
    const token=process.env.REPLICATE_API_TOKEN;
    if (!token) return fail("Replicate schema access is unavailable.",503);
    const context=character==="erika" ? await readErikaScene(new Date(),false,undefined,true) : await readSocialScene(character==="bella" ? "Bella" : "Mia");
    const outfit=typeof context.outfit==="string" ? context.outfit : context.outfit?.description ?? "";
    const moment={request:ownerRequest,activity:context.activity,location:context.environment?.description ??
      ("location" in context ? context.location : ""),outfit};
    const eventId=input.useGrok===true && typeof input.id==="string" && /^[a-f0-9-]{36}$/.test(input.id)
      ? "photo-engine-preview:"+input.id : undefined;
    if (input.useGrok===true && !eventId) return fail("A preview request ID is required.",400);
    const draft=parseGrokPhotoScene(input.fixture);
    return Response.json(await previewPhotograph(character,moment,token,config,{eventId,draft}),{headers});
  } catch {return fail("Could not complete the photography engine request.",503);}
}
