import {renderPhotoScene,resolveVisualScene} from "./photography/composer.ts";
export const cameraModes=["front","mirror","rear","friend","candid"] as const;
export type CameraMode=typeof cameraModes[number];
export const framings=["close","waist-up","full-length","wide"] as const;
export type Framing=typeof framings[number];
export const photoPoses=["rear-facing","three-quarter rear","side profile","front-facing"] as const;
type PhotoPose=typeof photoPoses[number];
export type PhotoPlan={camera:CameraMode;framing:Framing;subject:"character"|"surroundings";pose?:PhotoPose};
export type PhotoMoment={request:string;activity:string;location:string;outfit:string;hour?:number};

export const photoStyles={
  "everyday-v1":{name:"Everyday iPhone · v1",description:"Quick iPhone photo shared by text. Available light, directional light and casual framing. Natural posture and skin texture when a person is visible."},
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
  if (/\b(?:mirror\s+selfie|in front of (?:the |a |your )?mirror|selfie in (?:the |a )?mirror)\b/i.test(request)) return "mirror";
  if (/\b(?:taken by (?:a|your) friend|friend took|ask .* to take)\b/i.test(request)) return "friend";
  if (/\bcandid\b/i.test(request)) return "candid";
  if (/\b(?:rear camera|back camera)\b/i.test(request)) return "rear";
  if (/\b(?:selfie|front camera)\b/i.test(request)) return "front";
}
const ownFace=/\b(?:your face|your portrait|face close.up|headshot)\b/i;
const rearDetail=/\b(?:your (?:glutes|booty|buttocks|butt|backside|ass)|glute pose)\b/i;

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
  let chosen=backView && camera==="front" ? "mirror" : camera ?? suggested ?? fallback;
  const handsBusy=/\b(?:cooking|running|lifting|cycling|training|working out|laying|lying|kneeling|playing|swimming|baking|dancing|painting|climbing|driving)\b/i.test(activity+" "+request);
  const distance=requestedFraming(request);
  if ((chosen==="front" || chosen==="friend" && !company) && (handsBusy || distance==="full-length" || backView)) {
    chosen=company ? "friend" : "rear";
  }
  const framing=distance ?? (outfitCheck || rearDetail.test(request) ? "full-length" : undefined) ??
    (chosen==="rear" && handsBusy ? "wide" : suggestion?.framing) ??
    (chosen==="mirror" ? "full-length" : character==="mia" && chosen==="front" ? "close" : "waist-up");
  return {camera:chosen,framing, subject,...(pose ? {pose} : {})};
}

export function phonePhotoPrompt(moment:PhotoMoment,plan:PhotoPlan,_style:PhotoStyle=defaultPhotoStyle) {
  return renderPhotoScene(resolveVisualScene(moment,plan));
}
