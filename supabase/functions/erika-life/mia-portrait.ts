import {companionDb} from "../../../lib/companion-storage.ts";
import {downloadPhoto} from "../../../lib/photo-download.ts";

export async function reuseApprovedMiaPortrait() {
  const token=Deno.env.get("REPLICATE_API_TOKEN");
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const project=Deno.env.get("SUPABASE_URL");
  const [identity]=await companionDb<{version:string;approved_at:string}[]>(
    "erika_approved_character_photo_identities?character_id=eq.mia&select=version,approved_at");
  if (!token || !key || !project || !identity) return "portrait_unavailable";
  const storage=project+"/storage/v1/object/";
  const name="contact-mia-approved.jpg";
  const auth={apikey:key,Authorization:"Bearer "+key};
  const current=await fetch(storage+"authenticated/erika-photos/"+name,{method:"HEAD",headers:auth,signal:AbortSignal.timeout(8000)});
  if (current.ok) return "portrait_already_saved";

  const listing=await fetch("https://api.replicate.com/v1/predictions",{
    headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(10000),redirect:"error",
  });
  if (!listing.ok) return "history_unavailable";
  const rows=(await listing.json()).results;
  if (!Array.isArray(rows)) return "history_unavailable";
  const candidates=rows.filter(row=>row.version===identity.version && row.status==="succeeded" &&
    Date.parse(row.created_at)<=Date.parse(identity.approved_at) &&
    typeof row.input?.prompt==="string" && /\bportrait\b/i.test(row.input.prompt) &&
    !/\b(?:selfie|full.body)\b/i.test(row.input.prompt) &&
    typeof (Array.isArray(row.output) ? row.output[0] : row.output)==="string");
  if (candidates.length!==1) return candidates.length ? "portrait_ambiguous" : "portrait_not_retrievable";
  const output=Array.isArray(candidates[0].output) ? candidates[0].output[0] : candidates[0].output;
  try {
    const {bytes,contentType}=await downloadPhoto(output);
    if (contentType!=="image/jpeg") return "portrait_format_unavailable";
    const stored=await fetch(storage+"erika-photos/"+name,{
      method:"POST",headers:{...auth,"Content-Type":contentType,"x-upsert":"false"},
      body:bytes,signal:AbortSignal.timeout(12000),redirect:"error",
    });
    return stored.ok ? "portrait_saved" : "portrait_storage_unavailable";
  } catch {return "portrait_not_retrievable";}
}
