import Link from "next/link";
import {ResumeMessages} from "./message-resume";
import styles from "./phone-home.module.css";

const applications = [
  {name:"Messages",symbol:"💬",tone:"mint",href:"/threads"},
  {name:"Photos",symbol:"🌺",tone:"peach",href:"/photos"},
  {name:"Camera",symbol:"📷",tone:"slate"},
  {name:"Locations",symbol:"🧭",tone:"aqua",href:"/admin/locations"},
  {name:"Rooms",symbol:"🛋️",tone:"plum"},
  {name:"Calendar",symbol:"🗓️",tone:"rose",href:"/admin/calendar"},
  {name:"Wardrobe",symbol:"🧥",tone:"sand",href:"/admin/wardrobe"},
  {name:"Contacts",symbol:"👥",tone:"blue",href:"/contacts"},
  {name:"Activities",symbol:"🎒",tone:"lime",href:"/admin/activities"},
  {name:"Weather",symbol:"🌤️",tone:"sky"},
  {name:"Memories",symbol:"📖",tone:"violet",href:"/admin/memories"},
  {name:"Settings",symbol:"⚙️",tone:"steel",href:"/settings"},
  {name:"Phone",symbol:"📞",tone:"green",href:"/calls"},
];
const favorites=["Phone","Messages","Photos","Settings"];

export default function PhoneHome({preview=false}:{preview?:boolean}) {
  function tile(app:typeof applications[number]) {
    const contents=<><span className={styles.icon} data-tone={app.tone} aria-hidden="true">{app.symbol}</span>
      <span className={styles.label}>{app.name}</span></>;
    if (app.name==="Messages") return <ResumeMessages key={app.name} className={styles.tile}>{contents}</ResumeMessages>;
    return app.href
      ? <Link key={app.name} href={app.href} prefetch={false} className={styles.tile}>{contents}</Link>
      : <span key={app.name} className={styles.tile} aria-disabled="true" title="In development">{contents}</span>;
  }
  return <main className={styles.home}>
    <div className={styles.page}>
      {preview && <p className={styles.preview}>Home Screen preview</p>}
      <nav aria-label="Applications" className={styles.grid}>{applications.filter(app=>app.name!=="Phone").map(tile)}</nav>
      <nav aria-label="Favorites" className={styles.dock}>{favorites.map(name=>tile(applications.find(app=>app.name===name)!))}</nav>
    </div>
  </main>;
}
