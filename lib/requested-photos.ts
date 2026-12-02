import {personalPhotoQuery} from "./photo-assessment.ts";
import process from "node:process";
import {companionDb} from "./companion-storage.ts";

export const photoThreads=["erika","bella","mia"] as const;
export type PhotoThread=typeof photoThreads[number];
export function isPhotoThread(value:unknown):value is PhotoThread {return photoThreads.some(thread=>thread===value);}

export type RequestedPhoto = {
  reply?:string;id:string;thread:PhotoThread;request_text:string;
  origin?:"requested"|"spontaneous"|"camera";
  status:"queued"|"starting"|"pending"|"done"|"failed";
  failure_code?:string|null;
  created_at:string;image_path:string|null;delivered_at:string|null;
};
export const requestedPhotoTable="erika_requested_photos";
export const requestedPhotoFields="id,thread,request_text,status,created_at,image_path,delivered_at,failure_code,reply:capture_context->>reply";

export function recentRequestedPhotos(thread:PhotoThread) {
  const staging=process.env.SUPABASE_URL?.replace(/\/$/,"")==="https://mvkpgxqpcwsrdiqywohk.supabase.co";
  const fields=staging ? requestedPhotoFields+",origin" : requestedPhotoFields;
  return companionDb<RequestedPhoto[]>(requestedPhotoTable+"?thread=eq."+thread+"&select="+fields+
    (staging ? "&origin=neq.camera"+personalPhotoQuery : "")+"&order=created_at.desc&limit=25");
}
