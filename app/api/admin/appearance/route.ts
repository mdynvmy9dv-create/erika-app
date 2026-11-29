import {activePhotoStyle} from "@/lib/photo-style-store";
import {cameraModes,framings,phonePhotoPrompt,resolvePhotoPlan,type Photographer} from "@/lib/phone-photography";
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
      const moment={request:"",activity:routine.activity,location:place?.description??routine.location,outfit:routine.outfit};
      const plan=resolvePhotoPlan(character,moment);
      const prompt=phonePhotoPrompt(moment,plan,await activePhotoStyle());
      return Response.json({day,model:approved.model,renderEnabled:false,...erikaPhotoPrediction(prompt,approved,true)},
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
    const settingKeys=["seed","lora_scale","guidance_scale","num_inference_steps","aspect_ratio"];
    if (input.parameters && (typeof input.parameters!=="object" || Array.isArray(input.parameters) ||
      Object.keys(input.parameters).some(key=>!settingKeys.includes(key)))) {
      return Response.json({error:"Only the displayed generation settings can be previewed."},{status:400});
    }
    const config = parsePhotoConfig({...base,parameters:{...base.parameters,...input.parameters}});
    if (!config) return Response.json({error:"Invalid scalar generation settings."},{status:400});
    if (input?.mode==="compare-styles") {
      const valid=(v:unknown)=>typeof v==="string" && v.trim().length<=400;
      const moment={request:prompt,activity:"",location:valid(input.scene) ? input.scene.trim() : "",outfit:valid(input.outfit) ? input.outfit.trim() : ""};
      const character:Photographer=input.character;
      const suggested={
        camera:cameraModes.find(mode=>mode===input.camera) ?? "front",
        framing:framings.find(mode=>mode===input.framing) ?? "waist-up",
        subject:input.subject==="surroundings" ? "surroundings" as const : "character" as const,
      };
      const plan=resolvePhotoPlan(character,moment,suggested);
      const composer=(style:"everyday-v1"|"everyday-v2")=>erikaPhotoPrediction(phonePhotoPrompt(moment,plan,style),config,true,plan.subject==="character").input.prompt;
      const current=erikaPhotoPrediction(prompt,config);
      const {prompt:baseline,...settings}=current.input;
      return Response.json({model:config.model,version:config.version,settings,plan,baseline,v1:composer("everyday-v1"),v2:composer("everyday-v2"),renderEnabled:false},
        {headers:{"Cache-Control":"private, no-store"}});
    }
    return Response.json({model:config.model,...erikaPhotoPrediction(prompt,config)},{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return Response.json({error:"The requested model is unavailable."},{status:503});
  }
}
