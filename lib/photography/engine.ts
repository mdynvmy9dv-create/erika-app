import {parsePhotoConfig,type PhotoConfig} from "../erika-photo.ts";
import {defaultPhotoStyle,photoStyles,type Photographer,type PhotoMoment,type PhotoStyle} from "../phone-photography.ts";
import {applyProfileParameters,resolveProfile,selectPhotoProfile,type EngineConfig} from "./profiles.ts";
import {compilePhotoScene,type GrokPhotoScene} from "./scene.ts";

export function preparePhotograph(character:Photographer,moment:PhotoMoment,identity:PhotoConfig,
    draft?:GrokPhotoScene,config:EngineConfig={},style:PhotoStyle=defaultPhotoStyle) {
  const scene=compilePhotoScene(character,moment,draft);
  const profile=resolveProfile(selectPhotoProfile(moment,scene.plan),character,config);
  const approved=parsePhotoConfig(applyProfileParameters(identity,profile.parameters));
  if (!approved) throw Error("Invalid approved photography configuration.");
  const parts=profile.order.map(key=>scene.sections[key]).filter(Boolean);
  const unique=[...new Set([...parts,profile.direction,photoStyles[style].description].filter(Boolean))];
  return {scene,profile:profile.id,identity:approved,prompt:unique.join("\n")};
}

export type PreparedPhotograph=ReturnType<typeof preparePhotograph>;
