import {worldId} from "../../../lib/shared-world-store.ts";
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
  // The owner approved the portrait, full-body shot, and selfie from the
  // three successful solo tests immediately preceding model activation.
  const reviewed=rows.filter(row=>row.version===identity.version && row.status==="succeeded" &&
    Date.parse(row.created_at)<=Date.parse(identity.approved_at) && typeof row.input?.prompt==="string")
    .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,3);
  if (reviewed.length!==3 || !reviewed.some(row=>/\bselfie\b/i.test(row.input.prompt)) ||
      !reviewed.some(row=>/\bfull[ -]body\b/i.test(row.input.prompt))) return "portrait_ambiguous";
  const candidates=reviewed.filter(row=>/\bportrait\b/i.test(row.input.prompt) &&
    !/\b(?:selfie|full[ -]body)\b/i.test(row.input.prompt) &&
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

export async function auditMiaPortraitHistory(saveCandidates=false) {
  const token=Deno.env.get("REPLICATE_API_TOKEN");
  const [identity]=await companionDb<{version:string;approved_at:string}[]>(
    "erika_approved_character_photo_identities?character_id=eq.mia&select=version,approved_at");
  if (!token || !identity) return {status:"unavailable"};
  let next:string|null="https://api.replicate.com/v1/predictions";
  const stats={matched:0,preApproval:0,portraitCandidates:0,portraitOutputs:0,portraitAccessible:0};
  const outputs:{url:string;id:string;at:string}[]=[];
  let pages=0;
  while (next && pages<3) {
    const url=new URL(next);
    if (url.origin!=="https://api.replicate.com" || url.pathname!=="/v1/predictions" || url.username || url.password) break;
    const response=await fetch(url,{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(6000),redirect:"error"});
    if (!response.ok) return {status:"history_unavailable",providerStatus:response.status,...stats,pages};
    const payload=await response.json();
    if (!Array.isArray(payload.results)) break;
    for (const row of payload.results) {
      if (row.version!==identity.version || row.status!=="succeeded") continue;
      stats.matched++;
      if (!(Date.parse(row.created_at)<=Date.parse(identity.approved_at))) continue;
      stats.preApproval++;
      if (typeof row.input?.prompt!=="string" || !/\b(?:portrait|headshot|head and shoulders)\b/i.test(row.input.prompt) ||
          /\b(?:selfie|full[ -]body)\b/i.test(row.input.prompt)) continue;
      stats.portraitCandidates++;
      const output=Array.isArray(row.output) ? row.output[0] : row.output;
      if (typeof output==="string") {
        stats.portraitOutputs++;
        if (outputs.length<4 && typeof row.id==="string") outputs.push({url:output,id:row.id,at:row.created_at});
      }
    }
    next=typeof payload.next==="string" ? payload.next : null;
    pages++;
  }
  const access=await Promise.allSettled(outputs.map(output=>downloadPhoto(output.url)));
  stats.portraitAccessible=access.filter(result=>result.status==="fulfilled").length;
  const references:{filename:string;createdAt:string}[]=[];
  if (saveCandidates) {
    const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const project=Deno.env.get("SUPABASE_URL");
    if (!key || !project) return {status:"storage_unavailable",...stats,pages};
    for (const [index,result] of access.entries()) {
      if (result.status!=="fulfilled") continue;
      const {bytes,contentType,extension}=result.value;
      const source=outputs[index];
      const filename="studio-reference-"+await worldId("mia-portrait-candidate:"+source.id)+"."+extension;
      const storage=await fetch(project+"/storage/v1/object/erika-photos/"+filename,{
        method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":contentType,"x-upsert":"true"},
        body:bytes,redirect:"error",signal:AbortSignal.timeout(10000),
      });
      if (!storage.ok) continue;
      await companionDb("erika_photo_references?on_conflict=filename",{
        method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=representation"},
        body:JSON.stringify({filename,label:"Mia portrait candidate "+new Date(source.at).toLocaleString("en-US",{timeZone:"America/Los_Angeles",dateStyle:"short",timeStyle:"short"})}),
      });
      references.push({filename,createdAt:source.at});
    }
  }
  return {status:"history_checked",...stats,pages,truncated:!!next,references};
}
