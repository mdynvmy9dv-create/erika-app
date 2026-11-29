import {companionDb} from "./companion-storage.ts";
import {defaultPhotoStyle,photoStyles,type PhotoStyle} from "./phone-photography.ts";

export function isPhotoStyle(style:unknown):style is PhotoStyle {
  return typeof style==="string" && Object.hasOwn(photoStyles,style);
}

export async function activePhotoStyle():Promise<PhotoStyle> {
  try {
    const [row]=await companionDb<{active:string}[]>("erika_photo_style_state?id=eq.1&select=active");
    return isPhotoStyle(row?.active) ? row.active : defaultPhotoStyle;
  } catch {return defaultPhotoStyle;}
}
