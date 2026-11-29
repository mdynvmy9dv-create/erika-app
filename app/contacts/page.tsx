import Link from "next/link";
import {socialCharacters} from "@/lib/social-context";
import {MessengerIcon,ScreenHeader} from "../messenger-ui";
import {ContactAvatar} from "../thread-ui";

const names = ["Erika","Bella","Mia"] as const;
const chat = (name:typeof names[number]) => name==="Erika" ? "/" : "/threads?chat="+name.toLowerCase();

export default async function Contacts({searchParams}:{searchParams:Promise<{person?:string;group?:string}>}) {
  const {person,group} = await searchParams;
  const chosen = names.find(name=>name.toLowerCase()===person);
  return <main className="chat-shell">
    <ScreenHeader title={chosen ?? (group ? "Group members" : "Contacts")}
      back={{href:chosen ? chat(chosen) : group ? "/threads?chat=group" : "/threads",label:"Back to chats"}}/>
    <div className="chat-scroll">
      {chosen ? <div className="space-y-5 p-3">
        <div className="contact-profile flex flex-col items-center gap-3"><ContactAvatar name={chosen}/><p className="max-w-sm text-center text-sm text-[var(--hint)]">{socialCharacters[chosen]}</p></div>
        <Link href={chat(chosen)} className="settings-row settings-group"><MessengerIcon name="chat"/><span className="flex-1">Message {chosen}</span><MessengerIcon name="next"/></Link>
      </div> : <div className="settings-group">{names.map(name=><Link className="settings-row" key={name} href={group ? "/contacts?person="+name.toLowerCase() : chat(name)}>
        <ContactAvatar name={name}/><strong className="flex-1 text-sm">{name}</strong><MessengerIcon name="next"/>
      </Link>)}</div>}
    </div>
  </main>;
}
