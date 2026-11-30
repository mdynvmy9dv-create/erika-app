import {requireOwner} from "@/lib/owner-auth";
import {companionDb} from "@/lib/companion-storage";
import {photoThreads,requestedPhotoTable,type RequestedPhoto} from "@/lib/requested-photos";
import {activeCharacterPhoto} from "@/lib/character-photo-identity";
import {erikaPhotoPrediction} from "@/lib/erika-photo";
import {phonePhotoPrompt,type PhotoMoment,type PhotoPlan} from "@/lib/phone-photography";
import {defaultSpontaneousPolicy,isSpontaneousPolicy} from "@/lib/spontaneous-photo-policy";
import {worldId} from "@/lib/shared-world-store";

const headers={"Cache-Control":"private, no-store"};
const styles=["everyday-v1","everyday-v2"] as const;
const seed=62741;
const moment:PhotoMoment={request:"",activity:"Taking a quick selfie during a quiet afternoon at home",
  location:"Hallway by the apartment door, cloudy afternoon with soft window light",
  outfit:"White tank top, light blue jeans, everyday white sneakers"};
const plan:PhotoPlan={camera:"front",framing:"waist-up",subject:"character"};
const fields="id,thread,comparison_label,status,image_path,failure_code";

function available() {
  return process.env.VERCEL_ENV==="preview" &&
    process.env.SUPABASE_URL?.replace(/\/$/,"")==="https://mvkpgxqpcwsrdiqywohk.supabase.co";
}
function list() {
  return companionDb<Array<RequestedPhoto&{comparison_label:string}>>(
    requestedPhotoTable+"?comparison_label=in.(everyday-v1,everyday-v2)&select="+fields+"&order=thread,comparison_label&limit=60");
}
export async function GET(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (!available()) return new Response(null,{status:404,headers});
  try {
    const [[settings],comparisons]=await Promise.all([
      companionDb<{auto_requested_photos:boolean;photos:boolean;spontaneous_photo_policy:unknown}[]>("erika_delivery_settings?id=eq.1&select=auto_requested_photos,photos,spontaneous_photo_policy"),list(),
    ]);
    return Response.json({comparisons,settings:{...settings,spontaneous_photo_policy:isSpontaneousPolicy(settings?.spontaneous_photo_policy) ? settings.spontaneous_photo_policy : defaultSpontaneousPolicy}},{headers});
  } catch {return Response.json({error:"Comparisons unavailable."},{status:503,headers});}
}
export async function POST(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (!available()) return new Response(null,{status:404,headers});
  const value=await request.json().catch(()=>null);
  if (value?.comparison!=="controlled-v1" || value.approve!==true) {
    return Response.json({error:"Confirm the six-render comparison."},{status:400,headers});
  }
  try {
    const rows=(await Promise.all(photoThreads.map(async thread=>{
      const config=await activeCharacterPhoto(thread);
      if (!config || config.parameters.disable_safety_checker===true) throw Error("Approved identity unavailable");
      return Promise.all(styles.map(async style=>{
        const prompt=phonePhotoPrompt(moment,plan,style);
        return {id:await worldId("controlled-photo-v1:"+thread+":"+style),thread,prompt,capture_context:moment,
          request_text:"Appearance Studio comparison · "+style,
          comparison_label:style,
          submitted_input:{...erikaPhotoPrediction(prompt,{...config,parameters:{...config.parameters,seed,num_outputs:1}},true),style,plan,seed}};
      }));
    }))).flat();
    await companionDb(requestedPhotoTable+"?on_conflict=id",{method:"POST",
      headers:{Prefer:"resolution=ignore-duplicates,return=representation"},body:JSON.stringify(rows)});
    const ids=new Set(rows.map(row=>row.id));
    return Response.json({seed,comparisons:(await list()).filter(row=>ids.has(row.id))},{status:202,headers});
  } catch {return Response.json({error:"Could not queue the controlled comparison."},{status:503,headers});}
}
export async function PATCH(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (!available()) return new Response(null,{status:404,headers});
  const {autoRequested,spontaneousPolicy}=await request.json().catch(()=>({})) ?? {};
  const update=typeof autoRequested==="boolean" && spontaneousPolicy===undefined ? {auto_requested_photos:autoRequested}
    : autoRequested===undefined && isSpontaneousPolicy(spontaneousPolicy) ? {spontaneous_photo_policy:spontaneousPolicy,photos:false}
    : null;
  if (!update) return Response.json({error:"Invalid photo preference."},{status:400,headers});
  try {
    await companionDb("erika_delivery_settings?id=eq.1",{method:"PATCH",body:JSON.stringify(update)});
    return Response.json(update,{headers});
  } catch {return Response.json({error:"Could not save the photo preference."},{status:503,headers});}
}
