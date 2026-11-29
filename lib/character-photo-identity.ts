import {companionDb} from "./companion-storage.ts";
import {parsePhotoConfig,type PhotoConfig} from "./erika-photo.ts";
import {activePhotoConfig} from "./photo-model-config.ts";

export const photoCharacters = ["erika","bella","mia"] as const;
export type PhotoCharacter = typeof photoCharacters[number];
type ApprovedRow = {character_id:PhotoCharacter;model:string;version:string;trigger_word:string;parameters:PhotoConfig["parameters"]};

export async function approvedCharacterPhotos() {
  return companionDb<ApprovedRow[]>("erika_approved_character_photo_identities?select=character_id,model,version,trigger_word,parameters");
}

export async function activeCharacterPhoto(character:PhotoCharacter):Promise<PhotoConfig|null> {
  if (character==="erika") return activePhotoConfig();
  const row = (await approvedCharacterPhotos()).find(identity=>identity.character_id===character);
  return row ? parsePhotoConfig({...row,trigger:row.trigger_word,label:character+" approved solo identity"}) ?? null : null;
}
