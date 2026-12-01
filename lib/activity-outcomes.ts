import {companionDb,companionRpc} from "./companion-storage.ts";

export async function closeRecordedActivities(now:Date) {
  const rows=await companionDb<{id:string;revision:number}[]>(
    "erika_world_current?kind=eq.activity&state=in.(proposed,confirmed,current)&starts_at=not.is.null"+
    "&ends_at=lte."+encodeURIComponent(now.toISOString())+"&select=id,revision&order=ends_at.asc&limit=20");
  return Promise.allSettled(rows.map(row=>companionRpc<string|null>("erika_close_scheduled_activity",{
    activity_id:row.id,expected:row.revision,
  })));
}
