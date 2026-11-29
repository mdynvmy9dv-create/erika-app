import {lifeWindow} from "@/lib/life-schedule";
import {socialRoutines} from "@/lib/social-routines";
import {activeCharacterPhoto} from "@/lib/character-photo-identity";
import {requireOwner} from "@/lib/owner-auth";
import {activePhotoConfig} from "@/lib/photo-model-config";
import {getRoutinePlace,listVisualCandidates} from "@/lib/visual-environments";
import {erikaPhotoPrediction,parsePhotoConfig} from "@/lib/erika-photo";

export async function POST(request:Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const input = await request.json().catch(()=>null);
  if (input?.mode==="bella-spontaneous-preview" || input?.mode==="mia-spontaneous-preview") {
    const character = input.mode==="mia-spontaneous-preview" ? "mia":"bella";
    try {
      const approved=await activeCharacterPhoto(character);
      if (!approved) return Response.json({error:"The approved solo model is unavailable."},{status:409});
      const {day}=lifeWindow(new Date());
      const routine=socialRoutines(day)[character==="mia" ? "Mia":"Bella"];
      const place=await getRoutinePlace(routine.location).catch(()=>null);
      const prompt=[
        "Photorealistic vertical 9:16 front-camera selfie of one adult woman. Natural arm’s-length framing and light.",
        "Fictional day activity: "+routine.activity+".", "Setting: "+(place?.description??routine.location)+".",
        "Current routine outfit: "+routine.outfit+".",
      ].join(" ");
      return Response.json({day,model:approved.model,renderEnabled:false,...erikaPhotoPrediction(prompt,approved)},
        {headers:{"Cache-Control":"private, no-store"}});
    } catch {
      return Response.json({error:"The daily photo preview is unavailable."},{status:503});
    }
  }
  const prompt = typeof input?.prompt === "string" ? input.prompt.trim() : "";
  if (!prompt || prompt.length > 2000 || !["erika","bella","mia"].includes(input?.character)) {
    return Response.json({error:"Choose a character and enter a prompt up to 2,000 characters."},{status:400});
  }
  try {
    const active = await activePhotoConfig();
    const approved = input.character==="erika" ? null : await activeCharacterPhoto(input.character).catch(()=>null);
    const bella = input.character==="bella" ? (await listVisualCandidates()).find(row=>row.character_id==="bella") : undefined;
    if ((input.character==="bella" && !bella && !approved) || (input.character==="mia" && !approved)) {
      return Response.json({error:"The requested identity is unavailable."},{status:409});
    }
    const base = approved ?? (bella ? {model:bella.model,version:bella.version,trigger:bella.trigger_word,label:"Bella candidate",parameters:{}} : active);
    const config = parsePhotoConfig({...base,parameters:{...base.parameters,...input.parameters}});
    if (!config) return Response.json({error:"Invalid scalar generation settings."},{status:400});
    return Response.json({model:config.model,...erikaPhotoPrediction(prompt,config)},{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return Response.json({error:"The requested model is unavailable."},{status:503});
  }
}
