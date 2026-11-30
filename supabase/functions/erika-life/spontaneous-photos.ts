import {readErikaScene,readSocialScene} from "../../../lib/character-scene.ts";
import {activeCharacterPhoto} from "../../../lib/character-photo-identity.ts";
import {companionDb} from "../../../lib/companion-storage.ts";
import {portlandTime} from "../../../lib/life-schedule.ts";
import {phonePhotoPrompt,resolvePhotoPlan,type PhotoMoment} from "../../../lib/phone-photography.ts";
import {requestedPhotoTable} from "../../../lib/requested-photos.ts";
import {isSpontaneousPolicy,spontaneousCharacters,spontaneousEligible} from "../../../lib/spontaneous-photo-policy.ts";
import {worldId} from "../../../lib/shared-world-store.ts";

export async function queueSpontaneousPhotos(now:Date) {
  const {day,hour}=portlandTime(now);
  const [settings]=await companionDb<{spontaneous_photo_policy:unknown;photos:boolean}[]>(
    "erika_delivery_settings?id=eq.1&select=spontaneous_photo_policy,photos");
  const policy=settings?.spontaneous_photo_policy;
  if (settings?.photos || !isSpontaneousPolicy(policy)) return;
  const eligible=spontaneousCharacters.filter(thread=>spontaneousEligible(policy,thread,day,hour));
  if (!eligible.length) return;
  const ids=await Promise.all(eligible.map(thread=>worldId("spontaneous-photo:"+thread+":"+day)));
  const existing=await companionDb<{id:string}[]>(requestedPhotoTable+"?id=in.("+ids.join(",")+")&select=id");
  for (const [index,thread] of eligible.entries()) {
    const id=ids[index];
    if (existing.some(item=>item.id===id) || !await activeCharacterPhoto(thread)) continue;
    let moment:PhotoMoment;
    if (thread==="erika") {
      const [event]=await companionDb<{content:{photoMoment?:string;busy?:boolean}}[]>(
        "erika_life_events?day=eq."+day+"&task=eq.background&status=eq.done&select=content");
      if (!event?.content.photoMoment || event.content.busy) continue;
      const scene=await readErikaScene(now);
      if (scene.outfit?.occasion==="swim") continue;
      const privateMoment=scene.outfit?.occasion==="lounge";
      moment={request:privateMoment ? "Just the room, no people in frame." : "",activity:scene.activity,location:scene.environment?.description ?? "",outfit:scene.outfit?.description ?? ""};
    } else {
      const [share]=await companionDb<{day:string}[]>("erika_character_outreach?character_id=eq."+thread+"&day=eq."+day+"&select=day");
      if (!share) continue;
      const scene=await readSocialScene(thread==="bella" ? "Bella" : "Mia",now);
      if (scene.busy) continue;
      moment={request:"",activity:scene.activity,location:scene.environment?.description ?? scene.location,outfit:scene.outfit};
    }
    await companionDb(requestedPhotoTable+"?on_conflict=id",{
      method:"POST",headers:{Prefer:"resolution=ignore-duplicates"},
      body:JSON.stringify({id,thread,origin:"spontaneous",request_text:"",
        prompt:phonePhotoPrompt(moment,resolvePhotoPlan(thread,moment)),capture_context:moment}),
    });
  }
}
