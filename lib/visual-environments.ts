import {companionDb} from "./companion-storage.ts";
import type {Wear} from "./wardrobe.ts";

export type VisualEnvironment = {id:string; name:string; description:string; revision:number};
export type VisualCandidate = {character_id:"bella"|"mia"; model:string|null; version:string|null; trigger_word:string|null; status:string};
const environments = "erika_visual_environments";

export function environmentId(occasion:Wear["occasion"] | undefined, activity?:string, location?:string) {
  if (occasion === "work") return "workplace";
  if (occasion === "gym") return "gym";
  const place = location?.trim().toLowerCase().replaceAll(" ","-");
  if (place === "home") return "apartment";
  if (place && ["apartment","bedroom","bathroom","living-room","kitchen","gym","workplace","car","neighborhood"].includes(place)) return place;
  if (occasion === "lounge") return /bedtime|sleep/i.test(activity ?? "") ? "bedroom" : "living-room";
  if (occasion === "casual") return "neighborhood";
  return null;
}

export async function getVisualEnvironment(outfit:Wear|null, location?:string) {
  const id = environmentId(outfit?.occasion,outfit?.reason,location);
  if (!id) return null;
  return getEnvironmentById(id);
}

export async function getEnvironmentById(id:string) {
  const [row] = await companionDb<VisualEnvironment[]>(environments+"?id=eq."+encodeURIComponent(id)+"&select=id,name,description,revision");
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

const recurringPlaces:Record<string,Omit<VisualEnvironment,"revision">> = {
  "Bella and Mia’s apartment":{id:"bella-mia-apartment",name:"Bella and Mia’s apartment",description:"A compact Portland apartment with a moss-green sofa, a low walnut table, books and plants by the front windows."},
  "Jewelry store":{id:"jewelry-store",name:"Bella’s jewelry store",description:"Warm cream walls, dark blue cabinetry, two glass jewelry counters and small brass pendant lights."},
  "Portland neighborhood shops":{id:"vintage-shops",name:"Vintage shop row",description:"Low brick storefronts, wide display windows, painted wood signs, and sidewalk planters."},
  "College campus":{id:"college-campus",name:"Mia’s college campus",description:"Brick classroom buildings around a grassy courtyard, mature trees and concrete benches beside the library."},
  "Work":{id:"mia-workplace",name:"Mia’s workplace",description:"Small street-level shop with pale walls, a dark counter and a narrow staff area behind it."},
  "Near the shared apartment":{id:"bella-mia-neighborhood",name:"Bella and Mia’s neighborhood",description:"Quiet Portland block with painted wood porches, mature maples, and a small corner café."},
};

export async function establishRoutinePlaces(locations:string[]) {
  const entries = locations.map(location=>recurringPlaces[location]).filter(Boolean);
  if (!entries.length) return;
  await companionDb("erika_visual_environments?on_conflict=id",{
    method:"POST",headers:{Prefer:"resolution=ignore-duplicates"},body:JSON.stringify(entries),
  });
}

export async function getRoutinePlace(location:string) {
  const template=recurringPlaces[location];
  if (!template) return null;
  const [row]=await companionDb<VisualEnvironment[]>(environments+"?id=eq."+template.id+"&select=id,name,description,revision");
  return row ?? {...template,revision:0};
}
