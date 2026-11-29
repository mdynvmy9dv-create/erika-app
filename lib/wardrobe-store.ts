import {clothingActivity, portlandOutfitWeather} from "./wardrobe-routine.ts";
import {companionDb} from "./companion-storage.ts";
import {chooseOutfit, type Closet, type Wear} from "./wardrobe.ts";

export type ClosetRow = {revision: number; catalog: Closet; current_outfit: Wear | null};
const path = "erika_closet?id=eq.1";

export async function readCloset() {
  const [row] = await companionDb<ClosetRow[]>(path + "&select=revision,catalog,current_outfit");
  return row;
}

export async function reviseCloset(revision: number, patch: Partial<Omit<ClosetRow, "revision">>) {
  const [row] = await companionDb<ClosetRow[]>(path + "&revision=eq." + revision, {
    method:"PATCH", headers:{Prefer:"return=representation"},
    body:JSON.stringify({...patch, revision: revision + 1}),
  });
  return row;
}

export async function resolveOutfit(day: string, occasion: Wear["occasion"] = "casual", weather = "", change = false, automatic?: {now:Date; reason:string}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await readCloset();
    if (!row) return null;
    if (row.current_outfit && row.current_outfit.day > day) return null;
    const current = row.current_outfit;
    const now = automatic?.now ?? new Date();
    if (automatic && current?.day === day && (
      current.occasion === occasion || (current.changes ?? 0) >= 4 ||
      now.getTime() - Date.parse(current.changedAt ?? "") < 90 * 60_000
    )) return current;
    const selected = chooseOutfit(row.catalog, day, occasion, weather, current, change) ??
      (automatic && weather ? chooseOutfit(row.catalog, day, occasion, "", current, change) : null);
    if (selected === row.current_outfit || !selected) return selected;
    if (current?.day === day && current.items.join(",") === selected.items.join(",")) return current;
    const saved = await reviseCloset(row.revision, {current_outfit:{
      ...selected, changedAt:now.toISOString(), changes:current?.day === day ? (current.changes ?? 0) + 1 : 1,
      reason:automatic?.reason ?? (change ? "Owner requested change" : "Selected for the day"),
    }});
    if (saved) return saved.current_outfit;
    // A concurrent write can have committed an outfit in the meantime.
    if (change) return (await readCloset())?.current_outfit ?? null;
  }
  return (await readCloset())?.current_outfit ?? null;
}

export async function advanceWardrobe(now = new Date()) {
  const {day,occasion,reason} = clothingActivity(now);
  const current = (await readCloset())?.current_outfit;
  if (current?.day === day && current.occasion === occasion) return current;
  const weather = await portlandOutfitWeather(now);
  const selected = await resolveOutfit(day, occasion, weather, true, {now,reason});
  if (weather === "wet" && ["casual","work"].includes(occasion)) await suggestRainLayer().catch(() => undefined);
  return selected;
}

async function suggestRainLayer() {
  const row = await readCloset();
  if (!row || row.catalog.items.length >= 200 || row.catalog.items.some(item =>
    item.id === "suggested-rain-layer" || (item.slot === "layer" && item.weather.includes("wet"))
  )) return;
  await reviseCloset(row.revision,{catalog:{...row.catalog,items:[...row.catalog.items,{
    id:"suggested-rain-layer",slot:"layer",name:"Suggested lightweight rain shell",
    color:"charcoal",material:"water-resistant woven shell",style:"packable rain layer",
    occasions:["casual","work"],weather:["wet"],approved:false,
  }]}});

}

export async function learnOutfitPreference(wear: Wear, reply: string) {
  if (!/\bI (?:really )?(?:love|like|prefer|feel good in) (?:this|these|my)\b/i.test(reply)) return;
  const row = await readCloset();
  if (!row || row.current_outfit?.changedAt !== wear.changedAt) return;
  const styles = row.catalog.items.filter(item => wear.items.includes(item.id) && item.approved &&
    item.style.length <= 40 && reply.toLowerCase().includes(item.style.toLowerCase()));
  const preferences = [...new Set([...row.catalog.preferences, ...styles.map(item=>item.style)])].slice(0,20);
  if (preferences.length !== row.catalog.preferences.length) {
    await reviseCloset(row.revision,{catalog:{...row.catalog,preferences}});
  }
}

export async function recentOutfits() {
  return companionDb<{changed_at:string;outfit:Wear}[]>("erika_outfit_history?select=changed_at,outfit&order=revision.desc&limit=40");
}


export async function requestedGymOutfit(now=new Date()) {
  const {day}=clothingActivity(now);
  const current=(await readCloset())?.current_outfit;
  if (current?.day===day && current.occasion==="gym" && !/\b(?:boots?|heels?|slippers?)\b/i.test(current.description)) return current;
  const weather=await portlandOutfitWeather(now);
  const wear=await resolveOutfit(day,"gym",weather,true) ?? (weather ? await resolveOutfit(day,"gym","",true) : null);
  return wear?.occasion==="gym" ? wear : null;
}
