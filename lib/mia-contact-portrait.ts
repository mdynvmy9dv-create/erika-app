import {miaPortraitName} from "./appearance-gallery.ts";
import {companionDb} from "./companion-storage.ts";

export function miaPortraitSelectionEnabled() {
  return process.env.VERCEL_ENV === "preview" &&
    process.env.SUPABASE_URL?.replace(/\/$/, "") === "https://mvkpgxqpcwsrdiqywohk.supabase.co";
}

export async function selectedMiaPortrait() {
  if (!miaPortraitSelectionEnabled()) return;
  const [row] = await companionDb<{filename:string}[]>("erika_contact_photo_selection?character=eq.mia&select=filename");
  return miaPortraitName(row?.filename);
}

export async function selectMiaPortrait(filename:string) {
  if (!miaPortraitSelectionEnabled() || !miaPortraitName(filename)) throw Error("Invalid portrait selection");
  await companionDb("erika_contact_photo_selection?on_conflict=character", {
    method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=representation"},
    body:JSON.stringify({character:"mia",filename,selected_at:new Date().toISOString()}),
  });
}
