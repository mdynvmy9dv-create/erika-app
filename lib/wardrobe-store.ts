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

export async function resolveOutfit(day: string, occasion: Wear["occasion"] = "casual", weather = "", change = false) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await readCloset();
    if (!row) return null;
    if (row.current_outfit && row.current_outfit.day > day) return null;
    const selected = chooseOutfit(row.catalog, day, occasion, weather, row.current_outfit, change);
    if (selected === row.current_outfit || !selected) return selected;
    const saved = await reviseCloset(row.revision, {current_outfit:selected});
    if (saved) return saved.current_outfit;
    // A concurrent write can have committed an outfit in the meantime.
    if (change) return (await readCloset())?.current_outfit ?? null;
  }
  return (await readCloset())?.current_outfit ?? null;
}
