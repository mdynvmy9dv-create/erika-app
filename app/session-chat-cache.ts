"use client";

// Private data stays in this page session. A reload or a new tab starts empty.
const snapshots=new Map<string,unknown>();
export function readChatSnapshot<T>(key:string):T|undefined {
  return snapshots.get(key) as T|undefined;
}
export function writeChatSnapshot<T>(key:string,value:T) {
  snapshots.set(key,value);
}
export function clearChatSnapshots() {
  snapshots.clear();
}
