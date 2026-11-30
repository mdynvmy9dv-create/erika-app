import type {PhotoConfig} from "./erika-photo.ts";

export const submittedPhotoFields=["model","lora_scale","guidance_scale","num_inference_steps","aspect_ratio","megapixels",
  "width","height","num_outputs","output_format","output_quality","seed","go_fast","prompt_strength","disable_safety_checker"] as const;

type Scalar=boolean|number|string;
type InputProperty={type?:string;default?:unknown;enum?:unknown[]};
type CheckerSetting="enabled"|"disabled"|"unknown";

function scalar(value:unknown):value is Scalar {
  return typeof value==="boolean" || (typeof value==="number" && Number.isFinite(value)) ||
    (typeof value==="string" && value.length<=40);
}

export function photoParameters(input:Record<string,unknown>|undefined) {
  return Object.fromEntries(submittedPhotoFields.flatMap(key=>scalar(input?.[key]) ? [[key,input[key]]] : []));
}

function checkerSetting(value:unknown):CheckerSetting {
  return value===false ? "enabled" : value===true ? "disabled" : "unknown";
}

export function summarizePhotoSchema(config:PhotoConfig,properties?:Record<string,InputProperty>) {
  const field=properties?.disable_safety_checker;
  const explicit=Object.hasOwn(config.parameters,"disable_safety_checker");
  const defaultSetting=checkerSetting(field?.default);
  const defaults=photoParameters(Object.fromEntries(Object.entries(properties ?? {}).map(([key,property])=>[key,property.default])));
  const supported=properties ? Boolean(field) : null;
  return {
    configured:photoParameters(config.parameters),
    effectiveParameters:{...defaults,...photoParameters(config.parameters)},
    checker:{
      supported,
      parameter:field ? "disable_safety_checker" : null,
      values:field?.type==="boolean" ? [false,true] : field?.enum?.filter(value=>typeof value==="boolean") ?? [],
      default:defaultSetting,
      application:explicit ? checkerSetting(config.parameters.disable_safety_checker) : "inherited" as const,
      effective:supported ? explicit ? checkerSetting(config.parameters.disable_safety_checker) : defaultSetting : "unknown" as const,
    },
  };
}

export async function readReplicatePhotoSchema(config:PhotoConfig,token:string) {
  const response=await fetch("https://api.replicate.com/v1/models/"+config.model+"/versions/"+config.version,{
    headers:{Authorization:"Bearer "+token},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000),
  });
  if (!response.ok) return {status:response.status,...summarizePhotoSchema(config)};
  const data=await response.json();
  const properties=data?.openapi_schema?.components?.schemas?.Input?.properties;
  return {status:response.status,...summarizePhotoSchema(config,properties)};
}
