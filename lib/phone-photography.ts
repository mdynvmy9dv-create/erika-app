export const cameraModes=["front","mirror","rear","friend","candid"] as const;
export type CameraMode=typeof cameraModes[number];
export const framings=["close","waist-up","full-length","wide"] as const;
export type Framing=typeof framings[number];
export const photoPoses=["rear-facing","three-quarter rear","side profile","front-facing"] as const;
type PhotoPose=typeof photoPoses[number];
export type PhotoPlan={camera:CameraMode;framing:Framing;subject:"character"|"surroundings";pose?:PhotoPose};
export type PhotoMoment={request:string;activity:string;location:string;outfit:string};

export const photoStyles={
  "everyday-v1":{name:"Everyday iPhone · v1",description:"Quick iPhone photo shared by text. Available light, ordinary colors and casual framing. Natural posture and skin texture when a person is visible."},
  "everyday-v2":{name:"Everyday iPhone · v2",description:"Casual iPhone snapshot in available light, with relaxed framing and no retouching."},
} as const;
export type PhotoStyle=keyof typeof photoStyles;
export const defaultPhotoStyle:PhotoStyle="everyday-v2";

export const photographyHabits={
  erika:"Understated. Sends glimpses of coffee, cooking, exercise, and cars. Prefers simple front-camera selfies or a mirror when showing an outfit.",
  bella:"Social and decisive. Often asks a friend to take a quick photo when together. Likes outfit checks and pictures of jewelry or places she has found.",
  mia:"Spontaneous and playful. Quick front-camera selfies and photos of something funny or interesting nearby. A casual crop is fine.",
} as const;
export type Photographer=keyof typeof photographyHabits;

function requestedCamera(request:string):CameraMode|undefined {
  if (/\b(?:mirror\s+selfie|selfie in (?:the |a )?mirror)\b/i.test(request)) return "mirror";
  if (/\b(?:taken by (?:a|your) friend|friend took|ask .* to take)\b/i.test(request)) return "friend";
  if (/\bcandid\b/i.test(request)) return "candid";
  if (/\b(?:rear camera|back camera)\b/i.test(request)) return "rear";
  if (/\b(?:selfie|front camera)\b/i.test(request)) return "front";
}
const ownFace=/\b(?:your face|your portrait|face close.up|headshot)\b/i;
const rearDetail=/\b(?:your (?:glutes|booty)|glute pose)\b/i;

function requestedPose(request:string):PhotoPose|undefined {
  if (/\b(?:three.quarter rear|three.quarter back)\b/i.test(request)) return "three-quarter rear";
  if (/\b(?:rear.facing|back.facing|from (?:behind|the back)|back view|facing away|back to(?: the)? camera|turn (?:around|your back))\b/i.test(request) ||
      rearDetail.test(request)) return "rear-facing";
  if (/\b(?:side profile|side view|from the side|side.on|sideways)\b/i.test(request)) return "side profile";
  if (/\b(?:front.facing|front view|(?:face|facing)(?: the)? camera|from the front)\b/i.test(request)) return "front-facing";
}

function requestedFraming(request:string):Framing|undefined {
  if (/\b(?:full.body|full.length|head to toe|whole body)\b/i.test(request)) return "full-length";
  if (/\b(?:close.up|up close|headshot)\b/i.test(request)) return "close";
  if (/\b(?:waist.up|half.body)\b/i.test(request)) return "waist-up";
  if (/\b(?:wide shot|zoomed out)\b/i.test(request)) return "wide";
  if (ownFace.test(request)) return "close";
}
function requestedSubject(request:string):PhotoPlan["subject"]|undefined {
  if (/\b(?:without you|no (?:one|people)|just the (?:room|view|coffee|gym|car))\b/i.test(request)) return "surroundings";
  if (ownFace.test(request) || /\b(?:selfie|(?:photo|picture) of (?:you|your outfit)|wearing|outfit check)\b/i.test(request)) return "character";
}
export function parsePhotoPlan(value:unknown):PhotoPlan|undefined {
  if (!value || typeof value!=="object") return;
  const {camera,framing,subject,pose}=value as PhotoPlan;
  if (!cameraModes.includes(camera) || !framings.includes(framing) || !["character","surroundings"].includes(subject)) return;
  return {camera,framing,subject,...(pose && photoPoses.includes(pose) ? {pose} : {})};
}

export function resolvePhotoPlan(character:Photographer,moment:PhotoMoment,suggestion?:PhotoPlan):PhotoPlan {
  const {request,activity}=moment;
  const pose=requestedPose(request);
  const backView=pose==="rear-facing" || pose==="three-quarter rear";
  const outfitCheck=/\b(?:outfit|wearing|gym clothes)\b/i.test(request);
  const camera=requestedCamera(request) ?? (backView ? "rear" : outfitCheck ? "mirror" : undefined);
  const subject=requestedSubject(request) ?? (pose || outfitCheck || (camera && camera!=="rear") ? "character" : suggestion?.subject ?? "character");
  if (subject==="surroundings") return {camera:"rear",framing:requestedFraming(request) ?? suggestion?.framing ?? "wide",subject};
  const company=/\b(?:mutual friends|with friends|group outing|with bella|with mia|with erika)\b/i.test(activity);
  const fallback=character==="bella" && company ? "friend"
    : character==="erika" && /\b(?:workout|lifting|training|gym)\b/i.test(activity) ? "mirror" : "front";
  const suggested=suggestion?.camera==="friend" && !company ? undefined : suggestion?.camera;
  const chosen=backView && camera==="front" ? "mirror" : camera ?? suggested ?? fallback;
  return {camera:chosen, framing:requestedFraming(request) ?? (outfitCheck ? "full-length" : rearDetail.test(request) ? "full-length" : undefined) ??
    suggestion?.framing ?? (chosen==="mirror" ? "full-length" : character==="mia" && chosen==="front" ? "close" : "waist-up"), subject,...(pose ? {pose} : {})};
}

const direction:Record<CameraMode,string>={
  front:"Arm’s-length front-camera selfie, phone out of frame.",
  mirror:"Mirror selfie, one phone naturally off to the side.",
  rear:"Taken with the rear phone camera from where the photographer stands.",
  friend:"A friend takes a quick phone photo at eye level.",
  candid:"An unposed phone photo taken mid-activity.",
};
export function phonePhotoPrompt(moment:PhotoMoment,plan:PhotoPlan,style:PhotoStyle=defaultPhotoStyle) {
  const actionOverride=/\b(?:standing|stand up|sitting|sit down|kneeling|walking|running|lying down|laying down)\b/i.test(moment.request);
  const requestedClothes=/\b(?:wear(?:ing)?|dressed|change|outfit|top|jeans|leggings|yoga pants|sweats|sweatpants|pants|joggers?|trousers|pajamas|tracksuit|lingerie|underwear|bra|bodysuit|swimsuit|bikini|shorts|dress|shirt|hoodie|shoes|cap|hat)\b/i.test(moment.request);
  const requestedPlace=/\b(?:in|at|inside|outside|from|by)\s+(?:(?:your|the|our|a)\s+)?(bedroom|bathroom|gym|kitchen|work|car|park|living room|coffee shop)\b(?!\s+(?:clothes|outfit|wear)\b)/i.exec(moment.request)?.[1];
  const differentPlace=Boolean(requestedPlace && !new RegExp("\\b"+requestedPlace+"\\b","i").test(moment.location));
  const gym=/\b(?:gym (?:clothes|outfit|wear)|workout (?:clothes|outfit|wear))\b/i.test(moment.request);
  const explicitStyle=/\b(?:studio|editorial|cinematic|glamour|professional)\b/i.test(moment.request);
  const framing=plan.framing==="full-length"
    ? "full-length framing, with the entire head and both feet inside the frame and a little ground visible below."
    : plan.framing+" framing.";
  return [
    plan.camera==="candid" && plan.pose ? "Casual phone photograph at eye level." : direction[plan.camera],
    plan.subject==="character" ? framing : "Show the surroundings only, with no person in frame.",
    plan.pose ? "Subject pose: "+plan.pose+"." : "",
    plan.subject==="character" && plan.framing==="close" && plan.pose!=="rear-facing" && !rearDetail.test(moment.request)
      ? "Keep the visible face in clear focus, with natural features and unretouched skin texture." : "",
    moment.request ? "Requested details: "+moment.request : "",
    !differentPlace && moment.location ? "Setting: "+moment.location.slice(0,280) : "",
    !differentPlace && !actionOverride && !requestedClothes && moment.activity ? "Moment: "+moment.activity.slice(0,140) : "",
    plan.subject==="character" && !requestedClothes && !gym && moment.outfit ? "Wearing "+moment.outfit.slice(0,220) : "",
    plan.subject==="character" && gym && !/\b(?:boots?|heels?|slippers?|trainers?|sneakers?)\b/i.test(moment.request) ? "Athletic top, leggings or shorts, and trainers where the request leaves clothing open." : "",
    !moment.request && !explicitStyle && style==="everyday-v2" && plan.subject==="character" ? "Relaxed posture and an unforced expression." : "",
    explicitStyle ? "" : photoStyles[style].description,
  ].filter(Boolean).join(" ");
}
