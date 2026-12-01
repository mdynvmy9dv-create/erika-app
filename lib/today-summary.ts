import {companionRpc} from "./companion-storage.ts";

export type TodayCard = {
  character:string; place:string|null; activity:string|null; mood:string|null;
  shifts:{job_title:string;workplace:string;starts_at:string;ends_at:string;state:string}[];
  plans:{title:string;starts_at:string;state:string}[];
  milestone:string|null; recentPayday:string|null;
};

export function readToday() {
  return companionRpc<TodayCard[]>("erika_today_summary",{},AbortSignal.timeout(1500));
}
