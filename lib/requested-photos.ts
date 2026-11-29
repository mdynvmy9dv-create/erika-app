import {companionDb} from "./companion-storage.ts";

export type RequestedPhoto = {
  id:string;thread:"bella"|"mia";request_text:string;
  status:"queued"|"starting"|"pending"|"done"|"failed";
  created_at:string;image_path:string|null;delivered_at:string|null;
};
export const requestedPhotoTable="erika_requested_photos";
export const requestedPhotoFields="id,thread,request_text,status,created_at,image_path,delivered_at";

export function recentRequestedPhotos(thread:"bella"|"mia") {
  return companionDb<RequestedPhoto[]>(requestedPhotoTable+"?thread=eq."+thread+"&select="+requestedPhotoFields+"&order=created_at.desc&limit=25");
}
