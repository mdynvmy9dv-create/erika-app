import {companionDb} from "./companion-storage.ts";

export const inboxThreads = ["erika","bella","mia","group"] as const;
export type InboxThread = typeof inboxThreads[number];
export type InboxRow = {
  thread:InboxThread; received:number; read_through:number; forced_unread:boolean;
  pinned:boolean; muted:boolean; preview:string|null; preview_at:string|null;
};

export function inboxThread(value:unknown):value is InboxThread {
  return inboxThreads.some(thread=>thread===value);
}

export function inboxRows(thread?:InboxThread) {
  return companionDb<InboxRow[]>("erika_inbox?select=thread,received,read_through,forced_unread,pinned,muted,preview,preview_at"+
    (thread ? "&thread=eq."+thread : ""));
}
