import {isThreadMember} from "./conversation-audience.ts";
import {companionDb} from "./companion-storage.ts";
import type {SocialThread,SocialTurn} from "./social-threads.ts";

export const socialThreadPageSize=30;

export function socialThreadBoundary(cursor:string) {
  const parts=cursor.split("|");
  const [createdAt,id]=parts;
  if (parts.length!==2 ||
      !/^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/.test(createdAt) ||
      !Number.isFinite(Date.parse(createdAt)) ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) return;
  return "&or="+encodeURIComponent(
    "(created_at.lt."+createdAt+",and(created_at.eq."+createdAt+",id.lt."+id+"))");
}

export async function pageSocialThread(thread:SocialThread,boundary?:string) {
  if (!isThreadMember(thread,"alex")) return {turns:[],nextBefore:undefined};
  const rows=await companionDb<SocialTurn[]>(
    "erika_social_turns?thread=eq."+thread+"&select=*&order=created_at.desc,id.desc&limit="+
    (socialThreadPageSize+1)+(boundary ?? ""));
  const turns=rows.slice(0,socialThreadPageSize).reverse();
  const first=turns[0];
  return {turns,nextBefore:first && rows.length>socialThreadPageSize ? first.created_at+"|"+first.id : undefined};
}
