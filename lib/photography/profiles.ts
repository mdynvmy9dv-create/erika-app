import type {PhotoConfig} from "../erika-photo.ts";
import type {Photographer, PhotoMoment,PhotoPlan} from "../phone-photography.ts";

export const photoProfileIds=["close-selfie","mirror-selfie","full-body","everyday","fitness",
  "swimwear","lingerie","outdoor","low-light","environment","group"] as const;
export type ProfileId=typeof photoProfileIds[number];
export const photoSections=["camera","request","wardrobe","subject","location","look"] as const;
export type PhotoSection=typeof photoSections[number];
export const profileSettingKeys=["lora_scale","guidance_scale","num_inference_steps","megapixels","aspect_ratio"] as const;
type Parameters=Partial<Record<typeof profileSettingKeys[number],number|string>>;
export type ProfileOverride={order?:PhotoSection[];direction?:string;parameters?:Parameters};
export type EngineConfig={profiles?:Partial<Record<ProfileId,ProfileOverride>>;
  characters?:Partial<Record<Photographer,Partial<Record<ProfileId,ProfileOverride>>>>};

const cameraFirst:PhotoSection[]=["camera","request","wardrobe","subject","location","look"];
const subjectFirst:PhotoSection[]=["camera","subject","request","wardrobe","location","look"];
const placeFirst:PhotoSection[]=["camera","location","request","subject","wardrobe","look"];
export const defaultProfiles:Record<ProfileId,{direction:string;order:PhotoSection[]}>={
  "close-selfie":{direction:"Clear facial focus and natural skin texture.",order:subjectFirst},
  "mirror-selfie":{direction:"One coherent reflection, with the face unobstructed when visible.",order:cameraFirst},
  "full-body":{direction:"Keep head and both feet inside the frame with space to spare.",order:cameraFirst},
  everyday:{direction:"An ordinary iPhone snapshot with natural proportions and no retouching.",order:cameraFirst},
  fitness:{direction:"Keep equipment and body mechanics plausible for the activity.",order:cameraFirst},
  swimwear:{direction:"Follow the requested swim garment construction and coverage.",order:cameraFirst},
  lingerie:{direction:"Follow the requested apparel construction, fabric and coverage.",order:cameraFirst},
  outdoor:{direction:"Use natural outdoor light consistent with the setting.",order:placeFirst},
  "low-light":{direction:"Use available light, with readable detail and natural shadows.",order:placeFirst},
  environment:{direction:"Keep the object or environment as the subject.",order:placeFirst},
  group:{direction:"Keep each subject distinct and preserve their assigned position.",order:subjectFirst},
};

const wardrobePattern=/\b(?:wear(?:ing)?|dressed|outfit|clothes|lingerie|briefs|underwear|bra|bikini|swimsuit|leggings|pants|jeans|shorts|dress|shirt|hoodie|jacket|sweater|skirt|shoes|sneakers|bodysuit)\b/i;
export function overridesWardrobe(request:string) {return wardrobePattern.test(request);}

export function selectPhotoProfile(moment:PhotoMoment,plan:PhotoPlan,isGroup=false):ProfileId {
  if (isGroup) return "group";
  if (plan.subject==="surroundings") return "environment";
  if (plan.camera==="mirror") return "mirror-selfie";
  const request=moment.request;
  const wardrobe=overridesWardrobe(request) ? request : request+" "+moment.outfit;
  if (/\b(?:lingerie|bra and briefs|underwear)\b/i.test(wardrobe)) return "lingerie";
  if (/\b(?:bikini|swimwear|swimsuit)\b/i.test(wardrobe)) return "swimwear";
  if (/\b(?:gym|workout|lifting|training)\b/i.test(request+" "+moment.activity)) return "fitness";
  if (plan.camera==="front" && plan.framing==="close") return "close-selfie";
  if (plan.framing==="full-length") return "full-body";
  if (/\b(?:dark|low.light|night|dim)\b/i.test(request+" "+moment.location)) return "low-light";
  if (/\b(?:outdoor|outdoors|outside|park|trail)\b/i.test(request+" "+moment.location)) return "outdoor";
  return "everyday";
}

export function resolveProfile(id:ProfileId,character:Photographer,config:EngineConfig={}) {
  const general=config.profiles?.[id],personal=config.characters?.[character]?.[id];
  return {id,...defaultProfiles[id],...general,...personal,
    parameters:{...general?.parameters,...personal?.parameters}};
}

export function applyProfileParameters(identity:PhotoConfig,parameters:Parameters) {
  return {...identity,parameters:{...identity.parameters,...parameters}};
}

function record(value:unknown):value is Record<string,unknown> {
  return !!value && typeof value==="object" && !Array.isArray(value);
}
function validOverride(value:unknown) {
  if (!record(value) || Object.keys(value).some(key=>!["order","direction","parameters"].includes(key))) return false;
  const {order,direction,parameters}=value;
  if (order!==undefined && (!Array.isArray(order) || order.length!==photoSections.length ||
    new Set(order).size!==photoSections.length || order.some(v=>!photoSections.includes(v)))) return false;
  if (direction!==undefined && (typeof direction!=="string" || direction.length>180 || /[\r\n]/.test(direction))) return false;
  if (parameters===undefined) return true;
  if (!record(parameters)) return false;
  return Object.entries(parameters).every(([key,v])=>{
    if (key==="aspect_ratio") return ["9:16","4:5","1:1","16:9"].includes(String(v));
    if (key==="megapixels") return v==="1" || v==="0.25";
    if (typeof v!=="number" || !Number.isFinite(v)) return false;
    return key==="lora_scale" ? v>=0.5 && v<=1.5
      : key==="guidance_scale" ? v>=1 && v<=8
      : key==="num_inference_steps" ? Number.isInteger(v)&&v>=12&&v<=45 : false;
  });
}
function validProfiles(value:unknown) {
  return record(value) && Object.entries(value).every(([id,override])=>
    photoProfileIds.includes(id as ProfileId) && validOverride(override));
}
export function parseEngineConfig(value:unknown):EngineConfig|undefined {
  if (!record(value) || Object.keys(value).some(key=>!["profiles","characters"].includes(key))) return;
  if (value.profiles!==undefined && !validProfiles(value.profiles)) return;
  if (value.characters!==undefined && (!record(value.characters) ||
    !Object.entries(value.characters).every(([character,profiles])=>["erika","bella","mia"].includes(character)&&validProfiles(profiles)))) return;
  return value as EngineConfig;
}
