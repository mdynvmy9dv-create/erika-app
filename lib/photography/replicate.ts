import type {PreparedPhotograph} from "./engine.ts";

type Property={type?:string;enum?:unknown[];minimum?:number;maximum?:number};
export type ReplicateInputSchema=Record<string,Property>;

export async function loadReplicateInputSchema(model:string,version:string,token:string) {
  const response=await fetch("https://api.replicate.com/v1/models/"+model+"/versions/"+version,{
    headers:{Authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(8000),cache:"no-store",
  });
  if (!response.ok) throw Error("Replicate model schema is unavailable.");
  const data=await response.json();
  const schema=data?.openapi_schema?.components?.schemas?.Input?.properties;
  if (!schema || typeof schema!=="object" || Array.isArray(schema)) throw Error("Replicate input definitions were unavailable.");
  return schema as ReplicateInputSchema;
}

export function composedPhotoPayload(prepared:PreparedPhotograph,seed?:number) {
  const {identity,scene,prompt}=prepared;
  const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const clean=prompt.replace(new RegExp("(^|\\W)("+["ERIKAV2","ERIKAFINAL","MIAV1",identity.trigger].map(escape).join("|")+")(?=$|\\W)","gi"),"$1").trim();
  const input={...identity.parameters,...(seed!==undefined ? {seed} : {}),
    prompt:scene.subjects.length ? identity.trigger+", "+clean : clean};
  return {version:identity.version,input};
}

export function replicatePhotoPayload(prepared:PreparedPhotograph,schema:ReplicateInputSchema,seed?:number) {
  const payload=composedPhotoPayload(prepared,seed);
  for (const [key,value] of Object.entries(payload.input)) {
    const field=schema[key];
    if (!field || (field.enum && !field.enum.includes(value)) ||
      (field.type==="integer" && !Number.isInteger(value)) ||
      (field.type==="number" && typeof value!=="number") ||
      (field.type==="boolean" && typeof value!=="boolean") ||
      (field.type==="string" && typeof value!=="string") ||
      (typeof value==="number" && ((field.minimum!==undefined && value<field.minimum) ||
        (field.maximum!==undefined && value>field.maximum)))) throw Error("Unsupported Replicate input: "+key);
  }
  return payload;
}
