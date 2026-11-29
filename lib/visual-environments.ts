import {companionDb} from "./companion-storage.ts";
import type {Wear} from "./wardrobe.ts";

export type VisualEnvironment = {id:string; name:string; description:string; revision:number};
export type VisualCandidate = {character_id:"bella"|"mia"; model:string|null; version:string|null; trigger_word:string|null; status:string};
const environments = "erika_visual_environments";

export function environmentId(occasion:Wear["occasion"] | undefined, activity?:string, location?:string) {
  if (occasion === "work") return "workplace";
  if (occasion === "gym") return "gym";
  const place = location?.trim().toLowerCase().replaceAll(" ","-");
  if (place && ["apartment","bedroom","bathroom","living-room","kitchen","gym","workplace","car","neighborhood"].includes(place)) return place;
  if (occasion === "lounge") return /bedtime|sleep/i.test(activity ?? "") ? "bedroom" : "living-room";
  if (occasion === "casual") return "neighborhood";
  return null;
}

export async function getVisualEnvironment(outfit:Wear|null, location?:string) {
  const id = environmentId(outfit?.occasion,outfit?.reason,location);
  if (!id) return null;
  const [row] = await companionDb<VisualEnvironment[]>(environments+"?id=eq."+id+"&select=id,name,description,revision");
  return row ?? null;
}

export function listVisualEnvironments() {
  return companionDb<VisualEnvironment[]>(environments+"?select=*&order=name");
}

export function listVisualCandidates() {
  return companionDb<VisualCandidate[]>("erika_character_visual_candidates?select=*&order=character_id");
}

export async function reviseVisualEnvironment(id:string, revision:number, description:string) {
  const [row] = await companionDb<VisualEnvironment[]>(environments+"?id=eq."+id+"&revision=eq."+revision,{
    method:"PATCH",headers:{Prefer:"return=representation"},
    body:JSON.stringify({description,revision:revision+1}),
  });
  return row;
}
