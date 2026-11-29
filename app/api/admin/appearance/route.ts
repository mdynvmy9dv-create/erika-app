import {activeCharacterPhoto} from "@/lib/character-photo-identity";
import {requireOwner} from "@/lib/owner-auth";
import {activePhotoConfig} from "@/lib/photo-model-config";
import {listVisualCandidates} from "@/lib/visual-environments";
import {erikaPhotoPrediction,parsePhotoConfig} from "@/lib/erika-photo";

export async function POST(request:Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const input = await request.json().catch(()=>null);
  const prompt = typeof input?.prompt === "string" ? input.prompt.trim() : "";
  if (!prompt || prompt.length > 2000 || !["erika","bella"].includes(input?.character)) {
    return Response.json({error:"Choose a character and enter a prompt up to 2,000 characters."},{status:400});
  }
  try {
    const active = await activePhotoConfig();
    const approved = input.character==="bella" ? await activeCharacterPhoto("bella").catch(()=>null) : null;
    const bella = input.character==="bella" ? (await listVisualCandidates()).find(row=>row.character_id==="bella") : undefined;
    if (input.character==="bella" && !bella) throw Error();
    const base = approved ?? (bella ? {model:bella.model,version:bella.version,trigger:bella.trigger_word,label:"Bella candidate",parameters:{}} : active);
    const config = parsePhotoConfig({...base,parameters:{...base.parameters,...input.parameters}});
    if (!config) return Response.json({error:"Invalid scalar generation settings."},{status:400});
    return Response.json({model:config.model,...erikaPhotoPrediction(prompt,config)},{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return Response.json({error:"The requested model is unavailable."},{status:503});
  }
}
