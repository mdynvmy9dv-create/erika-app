import {pilotEnv,imageProvider,falIdentity,falInput,submitFal,pollFal} from "./image-provider.ts";
import {readErikaScene} from "../../../lib/character-scene.ts";
import {planPhonePhoto} from "../../../lib/photo-planning.ts";
import {phonePhotoPrompt} from "../../../lib/phone-photography.ts";
import {activePhotoStyle} from "../../../lib/photo-style-store.ts";
import {downloadPhoto} from "../../../lib/photo-download.ts";
import {activePhotoConfig} from "../../../lib/photo-model-config.ts";
import webpush from "npm:web-push@3.6.7";
import {companionDb,companionRpc} from "../../../lib/companion-storage.ts";
import {validPushEndpoint} from "../../../lib/push-endpoint.ts";
import {erikaPhotoPrediction} from "../../../lib/erika-photo.ts";

type Settings = {proactive:boolean; photos:boolean; photo_reservation_cents:number};
type State = {settled:boolean; push_claimed:boolean; photo_status:string; prediction_id:string|null};
const predictions = "https://api.replicate.com/v1/predictions";
const deliveryPath = (day:string) => "erika_daily_delivery?day=eq."+day;
async function claim(day:string, field:string, from:string, patch:object) {
  return (await companionDb<unknown[]>(deliveryPath(day)+"&"+field+"=eq."+from,{
    method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(patch),
  })).length>0;
}
async function publish(day:string, category:string, text:string, media:string|null) {
  return companionRpc<boolean>("erika_append_message",{
    body:text,media,sent_at:new Date().toISOString(),import_key:"life:"+day+":"+category,message_role:"assistant",origin:"life",
  });
}
export async function setupPushKeys() {
  const { publicKey, privateKey } = webpush.generateVAPIDKeys();
  return companionRpc<boolean>("erika_init_push_keys", {public_key:publicKey,private_key:privateKey});
}
export async function pushInbox(now:Date) {
  const [devices, secrets, inbox] = await Promise.all([
    companionDb<{endpoint:string;subscription:{endpoint:string;keys:{auth:string;p256dh:string}}}[]>("erika_push_devices?select=endpoint,subscription&limit=5"),
    companionRpc<Record<string,string>>("erika_delivery_secrets",{}),
    companionDb<{thread:string;received:number;read_through:number;notified_through:number;preview_at:string|null}[]>(
      "erika_inbox?muted=eq.false&select=thread,received,read_through,notified_through,preview_at"),
  ]);
  const available=devices.filter(device=>validPushEndpoint(device.subscription.endpoint));
  if (!available.length || !secrets.erika_push_private || !secrets.erika_push_public) return 0;
  const due=inbox.filter(row=>row.received>Math.max(row.read_through,row.notified_through) &&
    row.preview_at && now.getTime()-Date.parse(row.preview_at)<24*60*60000);
  let accepted=0;
  for (const row of due) {
    const lease=encodeURIComponent(now.toISOString());
    const expired=encodeURIComponent(new Date(now.getTime()-90000).toISOString());
    const path="erika_inbox?thread=eq."+row.thread;
    const [claimed]=await companionDb<unknown[]>(path+"&muted=eq.false&received=eq."+row.received+
      "&read_through=lt."+row.received+"&notified_through=lt."+row.received+
      "&or=(push_lease.is.null,push_lease.lt."+expired+")",{
        method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({push_lease:now.toISOString()}),
      });
    if (!claimed) continue;
    const results=await Promise.all(available.map(async ({endpoint,subscription})=>{
      try {
        await webpush.sendNotification(subscription, JSON.stringify({thread:row.thread}), {
          vapidDetails:{subject:"https://github.com/mdynvmy9dv-create/erika-app",publicKey:secrets.erika_push_public,privateKey:secrets.erika_push_private},
          TTL:3600, timeout:8000,
        });
        return true;
      } catch (error) {
        const status=(error as {statusCode?:number}).statusCode;
        if (status===404 || status===410) {
          await companionDb("erika_push_devices?endpoint=eq."+encodeURIComponent(endpoint),{method:"DELETE"}).catch(()=>undefined);
        } else console.error("Erika push delivery failed", status ?? "network");
        return false;
      }
    }));
    if (results.includes(true)) {
      accepted++;
      await companionDb(path+"&push_lease=eq."+lease+"&notified_through=lt."+row.received,{
        method:"PATCH",body:JSON.stringify({notified_through:row.received,push_lease:null}),
      });
    }
  }
  return accepted;
}
async function photo(day:string, state:State, settings:Settings, moment:string) {
  const token=Deno.env.get("REPLICATE_API_TOKEN");
  if(!settings.photos || !moment || ["done","failed","starting","saving"].includes(state.photo_status)) return false;
  const read=await pilotEnv((name:string)=>Deno.env.get(name),"erika",state.prediction_id);
  const selected=imageProvider(read,state.prediction_id,"erika");
  if (!(selected==="fal" ? read("FAL_KEY") : token)) return false;
  const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
  if(state.photo_status==="none"){
    const weekday=new Date(day+"T12:00:00Z").getUTCDay();
    if(weekday!==2 && weekday!==5) return false;
    const {outfit,environment} = await readErikaScene();
    if (outfit && ["swim", "lounge"].includes(outfit.occasion)) return false;
    if(!await claim(day,"photo_status","none",{photo_status:"starting"})) return false;
    try{
      const config=await activePhotoConfig();
      const identity=selected==="fal" ? falIdentity(read,"erika",config.parameters.lora_scale) : undefined;
      if(!await companionRpc<boolean>("erika_reserve_budget",{event_id:"photo:"+day,amount:settings.photo_reservation_cents})){
        await claim(day,"photo_status","starting",{photo_status:"failed"});
        return false;
      }
      const context={request:"",activity:moment,location:environment?.description ?? "",outfit:outfit?.description ?? ""};
      const [plan,style]=await Promise.all([planPhonePhoto("erika",context,"photo-direction:daily:"+day),activePhotoStyle()]);
      const prompt=phonePhotoPrompt(context,plan,style);
      const payload=erikaPhotoPrediction(prompt,config,true,plan.subject==="character");
      if (identity) {
        const id=await submitFal(falInput(payload.input.prompt,identity,config.parameters.disable_safety_checker===true));
        await claim(day,"photo_status","starting",{photo_status:"pending",prediction_id:id});
        return false;
      }
      const started=await fetch(predictions,{method:"POST",headers:{...headers,"Cancel-After":"1m"},redirect:"error",signal:AbortSignal.timeout(15000),body:JSON.stringify(payload)});
      if(!started.ok)throw Error("Photo prediction failed");
      const prediction=await started.json();
      if(typeof prediction.id!=="string")throw Error("Photo prediction ID missing");
      await claim(day,"photo_status","starting",{photo_status:"pending",prediction_id:prediction.id});
      return false;
    }catch{
      await claim(day,"photo_status","starting",{photo_status:"failed"});
      console.error("Erika spontaneous photo could not start");
      return false;
    }
  }
  if(state.photo_status!=="pending" || !state.prediction_id) return false;
  const poll=selected==="fal" ? await pollFal(state.prediction_id) : await fetch(predictions+"/"+encodeURIComponent(state.prediction_id),{headers,redirect:"error",signal:AbortSignal.timeout(10000)});
  if(!poll.ok) {
    if(selected==="fal" && poll.status===404) await claim(day,"photo_status","pending",{photo_status:"failed"});
    return false;
  }
  const prediction=await poll.json();
  if(["failed","canceled"].includes(prediction.status)){
    await claim(day,"photo_status","pending",{photo_status:"failed"});
    return false;
  }
  if(prediction.status!=="succeeded" || !await claim(day,"photo_status","pending",{photo_status:"saving"})) return false;
  try {
    const output=Array.isArray(prediction.output)?prediction.output[0]:prediction.output;
    const { bytes, contentType:type, extension } = await downloadPhoto(output,selected);
    const name="erika-life-"+day+"."+extension;
    const url=Deno.env.get("SUPABASE_URL"), key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const stored=await fetch(url+"/storage/v1/object/erika-photos/"+name,{
      method:"POST",headers:{apikey:key!,Authorization:"Bearer "+key,"Content-Type":type,"x-upsert":"false"},body:bytes,
      redirect:"error",signal:AbortSignal.timeout(12000),
    });
    if(!stored.ok) throw Error("Photo storage failed");
    await publish(day,"photo","A little snapshot from my day.","/api/photos/"+name);
    await claim(day,"photo_status","saving",{photo_status:"done"});
    return true;
  } catch {
    await claim(day,"photo_status","saving",{photo_status:"failed"});
    console.error("Erika spontaneous photo could not be saved");
    return false;
  }
}
export async function deliverLife(day:string) {
  const [[settings],[scene]] = await Promise.all([
    companionDb<Settings[]>("erika_delivery_settings?id=eq.1&select=proactive,photos,photo_reservation_cents"),
    companionDb<{content:{outreach?:string;photoMoment?:string}}[]>("erika_life_events?day=eq."+day+"&task=eq.background&status=eq.done&select=content"),
  ]);
  if(!scene || !settings)return;
  await companionDb("erika_daily_delivery?on_conflict=day",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates"},body:JSON.stringify({day})});
  const [state]=await companionDb<State[]>(deliveryPath(day)+"&select=settled,push_claimed,photo_status,prediction_id");
  if(!state || state.settled) return;
  if(settings.proactive && scene.content.outreach){
    await publish(day,"text",scene.content.outreach,null);
  }
  await photo(day,state,settings,scene.content.photoMoment??"");
  const [latest] = await companionDb<State[]>(deliveryPath(day)+"&select=photo_status");
  if (latest && !["starting","pending","saving"].includes(latest.photo_status)) {
    await claim(day,"settled","false",{settled:true});
  }
}
