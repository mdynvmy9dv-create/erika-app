import {isSocialThread} from "@/lib/social-threads";
import ThreadsView from "./threads-view";

export default async function ThreadsPage({searchParams}:{searchParams:Promise<{chat?:string}>}) {
  const {chat} = await searchParams;
  const thread = isSocialThread(chat) ? chat : undefined;
  return <ThreadsView key={thread ?? "directory"} thread={thread}/>;
}
