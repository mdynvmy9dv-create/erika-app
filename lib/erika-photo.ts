import {photoCameraDirection} from "./photo-scene.ts";
export const ERIKA_PHOTO_VERSION = "4bad9e6b5d56fafc94e485713e811282ac2102a3f5df5da22fa95c3099daf236";

type Parameter = string | number | boolean | null;
export type PhotoConfig = {
  model: string;
  version: string;
  trigger: string;
  parameters: Record<string, Parameter>;
  label: string;
};
export type PhotoRevision = PhotoConfig & { id: number; created_at: string };

export const originalPhotoConfig: PhotoConfig = {
  model: "mdynvmy9dv-create/erikafinal",
  version: ERIKA_PHOTO_VERSION,
  trigger: "ERIKAFINAL",
  parameters: {},
  label: "Original pin (archived)",
};

export function parsePhotoConfig(value: unknown): PhotoConfig | undefined {
  if (!value || typeof value !== "object") return;
  const { model, version, trigger, parameters, label } = value as Partial<PhotoConfig>;
  if (typeof model !== "string" || model.length > 160 || !/^[\w-]+\/[\w-]+$/.test(model) ||
      typeof version !== "string" || !/^[a-f0-9]{64}$/.test(version) ||
      typeof trigger !== "string" || !trigger.trim() || trigger.length > 80 || /[\r\n]/.test(trigger) ||
      typeof label !== "string" || !label.trim() || label.length > 120 ||
      !parameters || typeof parameters !== "object" || Array.isArray(parameters)) return;
  const entries = Object.entries(parameters);
  if (entries.length > 24 || entries.some(([name, input]) =>
    !/^[a-z][a-z0-9_]{0,47}$/.test(name) || ["prompt","__proto__","constructor","prototype"].includes(name) ||
    !(input === null || typeof input === "boolean" || (typeof input === "number" && Number.isFinite(input)) ||
      (typeof input === "string" && input.length <= 300 && !/https?:\/\//i.test(input)))
  )) return;
  return { model, version, trigger:trigger.trim(), parameters:Object.fromEntries(entries), label:label.trim() };
}

export function erikaPhotoPrediction(prompt: string, config: PhotoConfig = originalPhotoConfig, cameraComposed=false, includesCharacter=true) {
  const escaped = config.trigger.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const modelPrompt = config.trigger.toUpperCase() === originalPhotoConfig.trigger
    ? prompt : prompt.replace(/\bERIKAFINAL\b,?\s*/gi, "").trim();
  const composed = !cameraComposed && config.trigger.toUpperCase() === "ERIKAV2" ? photoCameraDirection(modelPrompt) + " " + modelPrompt : modelPrompt;
  const hasTrigger = new RegExp("(^|\\W)" + escaped + "(?=$|\\W)", "i").test(modelPrompt);
  return {
    version: config.version,
    input: { ...config.parameters, prompt: hasTrigger || !includesCharacter ? composed : `${config.trigger}, ${composed}` },
  };
}

export type DetailCharacter = "erika" | "mia" | "bella";
const defaultDetailUrl="https://huggingface.co/shahtab/FLUXNSFWunlock/resolve/main/aidmaNSFWunlock-FLUX-V0.2.safetensors";
const detailTrigger="aidmaNSWFunlock";

function adapterScale(value:string|undefined) {
  if (!value?.trim()) return undefined;
  const scale=Number(value);
  return Number.isFinite(scale) && scale>=-1 && scale<=3 ? scale : undefined;
}

export function detailAdapter(character:DetailCharacter,env:(key:string)=>string|undefined) {
  const key="REPLICATE_DETAIL_EXTRA_LORA";
  const local=key+"_"+character.toUpperCase();
  const globalUrl=env(key)?.trim();
  const url=env(local)?.trim() || globalUrl || defaultDetailUrl;
  const scale=adapterScale(env(local+"_SCALE")) ?? adapterScale(env(key+"_SCALE")) ??
    (globalUrl && url===globalUrl && url!==defaultDetailUrl ? 0.55 : 0.20);
  return {url,scale};
}

/** Final settings for ordinary staging renders; comparisons retain their saved inputs. */
export function crispReplicatePayload(payload: ReturnType<typeof erikaPhotoPrediction>, adapter:ReturnType<typeof detailAdapter>, cameraMode?: string) {
  const folded=["waist_height_timer","mattress_level_timer","pillow_height_timer"].includes(cameraMode ?? "");
  const input: Record<string, Parameter> & {prompt:string} = {...payload.input,
    megapixels:"1", output_format:"png", go_fast:false, num_inference_steps:36,
    guidance_scale:2.2, lora_scale:folded || cameraMode==="knee_height_timer" ? 0.8 : 0.85,
    aspect_ratio:folded ? "3:4" : "9:16"};
  delete input.output_quality;
  input.extra_lora=adapter.url;
  input.extra_lora_scale=adapter.scale;
  if (adapter.url===defaultDetailUrl && !input.prompt.split(/[^\w]+/).includes(detailTrigger)) {
    const tail="Raw unedited iPhone photo";
    input.prompt=input.prompt.includes(tail) ? input.prompt.replace(tail,detailTrigger+". "+tail) : input.prompt+" "+detailTrigger;
  }
  return {version:payload.version,input};
}
