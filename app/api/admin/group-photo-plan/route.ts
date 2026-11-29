import {requireOwner} from "@/lib/owner-auth";
import {activeCharacterPhoto,photoCharacters,type PhotoCharacter} from "@/lib/character-photo-identity";
import {planGroupPhoto} from "@/lib/group-photo-plan";

export async function POST(request:Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const input = await request.json().catch(()=>null);
  const participants = input?.characters;
  if (!Array.isArray(participants) || participants.length<2 || participants.length>3 ||
      new Set(participants).size!==participants.length || !participants.every(id=>photoCharacters.includes(id)) ||
      typeof input?.scene!=="string" || !input.scene.trim() || input.scene.length>2000) {
    return Response.json({error:"Choose two or three distinct characters and enter a scene up to 2,000 characters."},{status:400});
  }
  try {
    const subjects = await Promise.all(participants.map(async (character:PhotoCharacter)=>({
      character,identity:await activeCharacterPhoto(character),
    })));
    try {
      return Response.json(planGroupPhoto(subjects,input.scene),{headers:{"Cache-Control":"private, no-store"}});
    } catch(error) {
      return Response.json({error:error instanceof Error ? error.message : "Could not plan this photo."},{status:409});
    }
  } catch {
    return Response.json({error:"Identity settings unavailable."},{status:503});
  }
}
