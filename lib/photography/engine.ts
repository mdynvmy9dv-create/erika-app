import {renderPhotoScene} from "./composer.ts";
import {parsePhotoConfig,type PhotoConfig} from "../erika-photo.ts";
import {defaultPhotoStyle,photoStyles,type Photographer,type PhotoMoment,type PhotoStyle} from "../phone-photography.ts";
import {applyProfileParameters,defaultProfiles,resolveProfile,selectPhotoProfile,type EngineConfig} from "./profiles.ts";
import {compilePhotoScene,type GrokPhotoScene} from "./scene.ts";

export function preparePhotograph(character:Photographer,moment:PhotoMoment,identity:PhotoConfig,
    draft?:GrokPhotoScene,config:EngineConfig={},style:PhotoStyle=defaultPhotoStyle) {
  const scene=compilePhotoScene(character,moment,draft,identity.trigger);
  const profile=resolveProfile(selectPhotoProfile(moment,scene.plan),character,config);
  const approved=parsePhotoConfig(applyProfileParameters(identity,profile.parameters));
  if (!approved) throw Error("Invalid approved photography configuration.");
  const parts=profile.order.map(key=>scene.sections[key]);
  if (profile.direction!==defaultProfiles[profile.id].direction &&
    !/\b(framing|camera|selfie|setting|wearing|send me|go to)\b/i.test(profile.direction)) parts.push(profile.direction);
  return {scene,profile:profile.id,identity:approved,prompt:renderPhotoScene({...scene.visual,triggerToken:""},parts)};

}

export type PreparedPhotograph=ReturnType<typeof preparePhotograph>;
