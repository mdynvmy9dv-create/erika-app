import {generateText,selections} from "../model-router.ts";
import {stagingGrok} from "../grok-staging.ts";
import {photographyHabits,type Photographer,type PhotoMoment} from "../phone-photography.ts";
import {parseGrokPhotoScene} from "./scene.ts";

const instructions="Compose a single photograph with the fictional character and current context. Follow explicit requests; do not use previous photos. Do not invent or alter physical identity, training triggers, model or technical parameters. Return only JSON with camera (front/mirror/rear/friend/candid), framing (close/waist-up/full-length/wide), subject (character/surroundings), and optional pose (rear-facing/three-quarter rear/side profile/front-facing). Optional short strings: clothing, accessories, bodyPosition, cameraAngle, distance, cameraHeight, expression, gaze, phone, activity, location, environment, lighting, timeOfDay, intent, atmosphere, objects. Leave conflicting or unknown details out.";

export async function directPhotoWithGrok(character:Photographer,moment:PhotoMoment,eventId:string) {
  const route=(await selections()).direct;
  if (route.provider!=="xai" || route.model!==stagingGrok) throw Error("The approved Grok photography route is unavailable.");
  const result=await generateText("direct",[
    {role:"system",content:instructions+" Habits: "+photographyHabits[character]},
    {role:"user",content:JSON.stringify({character,...moment})},
  ],350,12000,route,eventId,true);
  const draft=parseGrokPhotoScene(JSON.parse(result.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi,"")));
  if (!draft) throw Error("Grok did not return a valid photography plan.");
  return draft;
}
