import {activeCharacterPhoto,photoCharacters} from "../character-photo-identity.ts";
import {companionDb} from "../companion-storage.ts";
import type {Photographer,PhotoMoment} from "../phone-photography.ts";
import {erikaPhotoPrediction} from "../erika-photo.ts";
import {phonePhotoPrompt,resolvePhotoPlan} from "../phone-photography.ts";
import {activePhotoStyle} from "../photo-style-store.ts";
import {preparePhotograph} from "./engine.ts";
import {directPhotoWithGrok} from "./grok.ts";
import {applyProfileParameters,parseEngineConfig,photoProfileIds,resolveProfile,type EngineConfig} from "./profiles.ts";
import {composedPhotoPayload,loadReplicateInputSchema,replicatePhotoPayload} from "./replicate.ts";
import type {GrokPhotoScene} from "./scene.ts";

export type EngineRevision={id:number;label:string;config:EngineConfig;created_at:string};

export async function engineRevisions() {
  const [revisions,[state]]=await Promise.all([
    companionDb<EngineRevision[]>("erika_photography_engine_revisions?select=*&order=id.desc&limit=100"),
    companionDb<{active_revision:number|null}[]>("erika_photography_engine_state?id=eq.1&select=active_revision"),
  ]);
  return {revisions,activeId:state?.active_revision ?? null};
}

export async function activeEngineRevision() {
  const [state]=await companionDb<{active_revision:number|null}[]>("erika_photography_engine_state?id=eq.1&select=active_revision");
  if (!state?.active_revision) return;
  const [revision]=await companionDb<EngineRevision[]>("erika_photography_engine_revisions?id=eq."+state.active_revision+"&select=*");
  if (!revision || !parseEngineConfig(revision.config)) throw Error("The active photography revision is invalid.");
  return revision;
}

export async function validateEngineRevision(config:EngineConfig,token:string) {
  await Promise.all(photoCharacters.map(async character=>{
    const identity=await activeCharacterPhoto(character);
    if (!identity) throw Error("The approved identity is unavailable.");
    const schema=await loadReplicateInputSchema(identity.model,identity.version,token);
    const probe=preparePhotograph(character,{request:"",activity:"",location:"",outfit:""},identity);
    for (const id of photoProfileIds) {
      const profile=resolveProfile(id,character,config);
      replicatePhotoPayload({...probe,identity:applyProfileParameters(identity,profile.parameters)},schema);
    }
  }));
}

export async function previewPhotograph(character:Photographer,moment:PhotoMoment,token:string|null,config:EngineConfig={},
    options:{eventId?:string;draft?:GrokPhotoScene;seed?:number}={}) {
  const [identity,style]=await Promise.all([activeCharacterPhoto(character),activePhotoStyle()]);
  if (!identity) throw Error("The approved photography identity is unavailable.");
  const [schema,draft]=await Promise.all([
    token===null ? undefined : loadReplicateInputSchema(identity.model,identity.version,token),
    options.eventId ? directPhotoWithGrok(character,moment,options.eventId) : options.draft,
  ]);
  const prepared=preparePhotograph(character,moment,identity,draft,config,style);
  const payload=schema ? replicatePhotoPayload(prepared,schema,options.seed) : composedPhotoPayload(prepared,options.seed);
  const baselinePlan=resolvePhotoPlan(character,moment,draft?.plan);
  const baseline=erikaPhotoPrediction(phonePhotoPrompt(moment,baselinePlan,style),
    {...identity,parameters:{...identity.parameters,...(options.seed!==undefined ? {seed:options.seed} : {})}},true,
    baselinePlan.subject==="character");
  return {baseline,request:moment.request,character,profile:prepared.profile,plan:prepared.scene.plan,subjects:prepared.scene.subjects,
    model:identity.model,trigger:identity.trigger,style,structured:draft ?? null,payload,renderEnabled:false as const};
}
