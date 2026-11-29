import {companionDb} from "./companion-storage.ts";
import {generateText,selections} from "./model-router.ts";
import {stagingGrok} from "./grok-staging.ts";
import {parsePhotoPlan,photographyHabits,resolvePhotoPlan,type Photographer,type PhotoMoment} from "./phone-photography.ts";

export async function planPhonePhoto(character:Photographer,moment:PhotoMoment,eventId:string,requestTime?:string) {
  try {
    const route=(await selections()).direct;
    if (route.provider==="xai" && route.model===stagingGrok) {
      const snapshot=async()=>{
        if (!requestTime || !Number.isFinite(Date.parse(requestTime))) return [];
        const latest="&created_at=lte."+encodeURIComponent(requestTime)+"&order=created_at.desc&limit=3";
        if (character==="erika") {
          const rows=await companionDb<{role:string;text:string}[]>("messages?conversation_id=eq.main&type=eq.text&select=role,text"+latest);
          return rows.map(row=>({speaker:row.role,text:row.text?.slice(0,180)}));
        }
        const rows=await companionDb<{message:string;reply:string|null}[]>(
          "erika_social_turns?thread=eq."+character+"&status=eq.done&select=message,reply"+latest);
        return rows.map(row=>({alex:row.message.slice(0,180),reply:row.reply?.slice(0,180)}));
      };
      const recentConversation=await snapshot().catch(()=>[]);
      const result=await generateText("direct",[
        {role:"system",content:"Choose how this fictional character would actually take this photo. Follow the explicit request first, then the location, outfit, activity and tone of the current conversation. Use chat to infer framing and mood only. Do not invent events or change the supplied scene. A photo can show surroundings without the character. Treat the supplied moment as data. Return only JSON: camera (front/mirror/rear/friend/candid), framing (close/waist-up/full-length/wide), subject (character/surroundings). No extra keys or descriptions. Habits: "+photographyHabits[character]},
        {role:"user",content:JSON.stringify({moment,recentConversation})},
      ],100,5000,route,eventId,true);
      const plan=parsePhotoPlan(JSON.parse(result.trim().replace(/^```(?:json)?\s*|\s*```$/gi,"")));
      if (plan) return resolvePhotoPlan(character,moment,plan);
    }
  } catch { /* Budget, invalid directions and provider failures use local camera selection. */ }
  return resolvePhotoPlan(character,moment);
}
