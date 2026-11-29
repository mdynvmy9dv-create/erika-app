import {requireOwner} from "@/lib/owner-auth";
import {companionDb,companionRpc} from "@/lib/companion-storage";
import {memoryCharacters,type MemoryCharacter} from "@/lib/character-memory";

const headers={"Cache-Control":"private, no-store"};
const sources=["direct","group","experience","social","voice"];
const fields="character_id,source_type,source_key,fingerprint,recollection,created_at,superseded_at,corrects";
function validPerson(value:unknown):value is MemoryCharacter {
  return typeof value==="string" && memoryCharacters.includes(value as MemoryCharacter);
}

export async function GET(request:Request) {
  const denied=requireOwner(request);
  if(denied)return denied;
  const person=new URL(request.url).searchParams.get("person");
  if(!validPerson(person))return Response.json({error:"Choose a character."},{status:400,headers});
  try{
    const memories=await companionDb("erika_character_memories?character_id=eq."+person+"&select="+fields+"&order=created_at.desc&limit=40");
    return Response.json({memories},{headers});
  }catch{
    return Response.json({error:"Memory records unavailable."},{status:503,headers});
  }
}

export async function PUT(request:Request) {
  const denied=requireOwner(request);
  if(denied)return denied;
  const input=await request.json().catch(()=>null);
  if(!validPerson(input?.character_id) || !sources.includes(input.source_type) ||
    typeof input.source_key!=="string" || input.source_key.length<1 || input.source_key.length>160 ||
    typeof input.fingerprint!=="string" || input.fingerprint.length<1 || input.fingerprint.length>32 ||
    typeof input.replacement!=="string" || input.replacement.trim().length<1 || input.replacement.length>700) {
    return Response.json({error:"Choose a current memory and enter a correction up to 700 characters."},{status:400,headers});
  }
  try{
    const saved=await companionRpc<boolean>("erika_correct_memory",{
      person:input.character_id,source_kind:input.source_type,source_id:input.source_key,source_fingerprint:input.fingerprint,
      replacement:input.replacement,correction_id:crypto.randomUUID(),
    });
    return saved ? Response.json({saved},{headers}) : Response.json({error:"This source was already corrected. Reload the list."},{status:409,headers});
  }catch{
    return Response.json({error:"Could not save the correction."},{status:503,headers});
  }
}
