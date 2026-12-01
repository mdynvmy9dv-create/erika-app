import {parsePhotoPlan,resolvePhotoPlan,type PhotoMoment,type PhotoPlan,type Photographer} from "../phone-photography.ts";
import {overridesWardrobe} from "./profiles.ts";

const detailKeys=["clothing","accessories","bodyPosition","cameraAngle","distance","cameraHeight","expression","gaze",
  "phone","activity","location","environment","lighting","timeOfDay","intent","atmosphere","objects"] as const;
type Detail=typeof detailKeys[number];
export type GrokPhotoScene={plan:PhotoPlan;details:Partial<Record<Detail,string>>};
const changedPlace=/\b(?:in|at|inside|outside|near|from|by|on)\s+(?:(?:my|your|our|the|a|an)\s+)?(bedroom|bathroom|gym|kitchen|work|car|park|living room|coffee shop|pool(?: deck)?|beach|studio|trail|rooftop)\b(?!\s+(?:clothes|outfit|wear)\b)/i;
const changedAction=/\b(?:standing|stand up|sitting|sit down|kneeling|walking|running|lying down|laying down)\b/i;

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

const cameraDirections={
  front:"Front-camera selfie at arm’s length. The recording phone remains out of frame.",
  mirror:"Mirror selfie with one reflected phone beside the face.",
  rear:"Rear-camera photograph from the photographer’s viewpoint.",
  friend:"Handheld phone photograph from a companion’s viewpoint.",
  candid:"Candid handheld phone photograph.",
};

export function compilePhotoScene(character:Photographer,moment:PhotoMoment,draft?:GrokPhotoScene) {
  const resolved=resolvePhotoPlan(character,moment,draft?.plan);
  const pose=resolved.subject==="character" ? resolved.pose ?? draft?.plan.pose : undefined;
  const plan={...resolved,...(pose ? {pose} : {})};
  const d=draft?.details ?? {};
  const person=plan.subject==="character";
  const wardrobeOverride=overridesWardrobe(moment.request);
  const place=changedPlace.exec(moment.request)?.[1];
  const location=place && !moment.location.toLowerCase().includes(place.toLowerCase())
    ? place : moment.location.trim() || d.location || "";
  const statePlaceMatches=location===moment.location.trim();
  const explicitCamera=!!moment.request && (/\b(?:camera|selfie|candid|mirror|framing|angle|view)\b/i.test(moment.request) ||
    draft?.plan.camera!==plan.camera || draft?.plan.framing!==plan.framing || draft?.plan.pose!==pose);
  const framing=plan.framing==="full-length" ? "Full-length, entire head and both feet inside the frame with ground below."
    : ({close:"Close composition.","waist-up":"Waist-up composition.",wide:"Wide composition."})[plan.framing];
  const unique=(parts:(string|undefined)[])=>[...new Set(parts.map(v=>v?.trim()).filter(Boolean))].join(" ");
  return {plan,subjects:person?[character]:[],sections:{
    camera:unique([cameraDirections[plan.camera],framing,
      ...(!explicitCamera ? [d.cameraAngle,d.distance,d.cameraHeight] : []),
      !moment.request && !["front","mirror"].includes(plan.camera) ? d.phone : undefined]),
    request:moment.request.trim(),
    wardrobe:person && !wardrobeOverride ? unique([moment.outfit || d.clothing,d.accessories]) : "",
    subject:person ? unique([pose ? "Subject pose: "+pose+"." : undefined,
      !moment.request && !pose ? d.bodyPosition : undefined,
      !moment.request ? d.expression : undefined,!moment.request ? d.gaze : undefined,
      !changedAction.test(moment.request) && !place ? moment.activity || d.activity : undefined])
      : "The scene or object is the subject, with no person in frame.",
    location:unique([location,!statePlaceMatches && !place ? d.environment : undefined,
      !moment.request ? d.objects : undefined]),
    look:unique([!moment.request || !/\b(?:light|sun|night|daylight|morning)\b/i.test(moment.request) ? d.lighting : undefined,
      !moment.request ? d.timeOfDay : undefined,!moment.request ? d.intent : undefined,!moment.request ? d.atmosphere : undefined]),
  }};
}
