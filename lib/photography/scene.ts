import {parsePhotoPlan,resolvePhotoPlan,type PhotoMoment,type PhotoPlan,type Photographer} from "../phone-photography.ts";
import {resolveVisualScene} from "./composer.ts";

const detailKeys=["clothing","accessories","bodyPosition","cameraAngle","distance","cameraHeight","expression","gaze",
  "phone","activity","location","environment","lighting","timeOfDay","intent","atmosphere","objects"] as const;
type Detail=typeof detailKeys[number];
export type GrokPhotoScene={plan:PhotoPlan;details:Partial<Record<Detail,string>>};
function safeDetail(value:unknown) {
  if (typeof value!=="string" || value.length>180 || /[\r\n]/.test(value)) return;
  const detail=value.trim();
  if (!detail || /\b(?:model|lora|trigger|seed|steps|guidance|safety checker|identity)\s*[:=]|\b(?:ignore|override) (?:the |all )?(?:instructions|rules)\b/i.test(detail)) return;
  if (/\b(?:bigger|smaller|larger|thinner|slimmer|longer|thicker|wider|narrower)\s+(?:eyes|face|waist|hips|legs|chest|nose|lips|body)\b/i.test(detail)) return;
  return detail;
}

export function parseGrokPhotoScene(value:unknown):GrokPhotoScene|undefined {
  if (!value || typeof value!=="object" || Array.isArray(value)) return;
  const source=value as Record<string,unknown>;
  const plan=parsePhotoPlan(source);
  if (!plan) return;
  return {plan,details:Object.fromEntries(detailKeys.flatMap(key=>{
    const detail=safeDetail(source[key]);
    return detail ? [[key,detail]] : [];
  }))};
}

export function compilePhotoScene(character:Photographer,moment:PhotoMoment,draft?:GrokPhotoScene,trigger="") {
  const plan=resolvePhotoPlan(character,moment,draft?.plan);
  const visual=resolveVisualScene(moment,plan,trigger,draft?.details);
  return {plan,subjects:plan.subject==="character"?[character]:[],visual,sections:{
    camera:visual.cameraAndFraming,request:"",wardrobe:visual.attireAndAppearance,subject:visual.subjectActionAndPose,
    location:visual.environment,look:""
  }};
}
