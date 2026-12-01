import Link from "next/link";
import {ProfileSections} from "./profile-sections";
import {readErikaScene,readSocialScene} from "@/lib/character-scene";
import {socialCharacters} from "@/lib/social-context";
import {MessengerIcon,ScreenHeader} from "../messenger-ui";
import {ContactAvatar} from "../thread-ui";

const names = ["Erika","Bella","Mia"] as const;
const chat = (name:typeof names[number]) => "/threads?chat="+name.toLowerCase();

export default async function Contacts({searchParams}:{searchParams:Promise<{person?:string;group?:string}>}) {
  const {person,group} = await searchParams;
  const chosen = names.find(name=>name.toLowerCase()===person);
  const scene=chosen==="Erika" ? await readErikaScene(new Date(),false,undefined,true).then(scene=>({
    location:scene.environment?.name ?? "",outfit:scene.outfit?.description ?? "",activity:scene.activity,
  })).catch(()=>null) : chosen ? await readSocialScene(chosen).catch(()=>null) : null;
  return <main className="chat-shell grouped-screen">
    <ScreenHeader large title={chosen ?? (group ? "Group members" : "Contacts")}
      back={{href:chosen ? "/contacts" : group ? "/threads?chat=group" : "/",label:chosen ? "Back to contacts" : group ? "Back to chats" : "Back to Home Screen"}}/>
    <div className="chat-scroll">
      {chosen ? <div className="space-y-5 p-3">
        <div className="contact-profile flex flex-col items-center gap-3"><ContactAvatar name={chosen}/><p className="max-w-sm text-center text-sm text-[var(--hint)]">{socialCharacters[chosen]}</p></div>
        <Link href={chat(chosen)} className="settings-row settings-group"><MessengerIcon name="chat"/><span className="flex-1">Message {chosen}</span><MessengerIcon name="next"/></Link>
        <ProfileSections key={chosen} person={chosen.toLowerCase()} scene={scene}/>
      </div> : <div className="settings-group">{names.map(name=><Link className="settings-row" key={name} href={"/contacts?person="+name.toLowerCase()}>
        <ContactAvatar name={name}/><strong className="flex-1 text-sm">{name}</strong><MessengerIcon name="next"/>
      </Link>)}</div>}
    </div>
  </main>;
}
