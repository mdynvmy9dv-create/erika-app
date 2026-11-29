import {approvedCharacterPhotos} from "@/lib/character-photo-identity";
import {requireOwner} from "@/lib/owner-auth";
import {listVisualCandidates,listVisualEnvironments,reviseVisualEnvironment} from "@/lib/visual-environments";

export async function GET(request:Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  try {
    const [environments,candidates,approved] = await Promise.all([listVisualEnvironments(),listVisualCandidates(),approvedCharacterPhotos().catch(()=>[])]);
    const identities = candidates.map(candidate => {
      const row = approved.find(approval=>approval.character_id===candidate.character_id);
      return row ? {...candidate,model:row.model,version:row.version,trigger_word:row.trigger_word,status:"active_solo"} : candidate;
    });
    return Response.json({environments,candidates:identities},{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return Response.json({error:"Visual world unavailable."},{status:503});
  }
}

export async function PUT(request:Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const input = await request.json().catch(()=>null);
  if (typeof input?.id !== "string" || !/^[a-z][a-z-]{1,32}$/.test(input.id) ||
      !Number.isSafeInteger(input.revision) || input.revision < 1 ||
      typeof input.description !== "string" || !input.description.trim() || input.description.length > 1000) {
    return Response.json({error:"Enter a description of 1–1,000 characters."},{status:400});
  }
  try {
    const environment = await reviseVisualEnvironment(input.id,input.revision,input.description.trim());
    return environment ? Response.json(environment) : Response.json({error:"This location changed. Reload before editing."},{status:409});
  } catch {
    return Response.json({error:"Could not save this location."},{status:503});
  }
}
