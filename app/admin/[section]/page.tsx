import Link from "next/link";
import {notFound} from "next/navigation";
import {ScreenHeader} from "../../messenger-ui";
import {sections} from "../sections";
import ModelSettings from "../model-settings";
import LifeActivity from "../life-activity";
import DeliveryDiagnostics from "../delivery-diagnostics";
import KindroidArchive from "../kindroid-archive";
import VisualWorld from "../visual-world";
import WorldCalendar from "../world-calendar";
import MemoryReview from "../memory-review";
import AppearanceStudio from "../appearance-studio";
import PhotographyEngine from "../photography-engine";
import WardrobeSettings from "../wardrobe-settings";
import PhotoModel from "../photo-model";
import PhotoDiagnostics from "../photo-diagnostics";
import CompanionDelivery from "../companion-delivery";
import PushSettings from "../push-settings";
import CompanionProfileSettings from "../companion-profile";
import FictionalEconomy from "../fictional-economy";
import CareerDirector from "../career-director";
import ThemeSettings from "../theme-settings";

const panels = {
  characters:<><Link className="mb-4 block text-[var(--accent)]" href="/contacts">View contacts</Link><CompanionProfileSettings/></>,
  calendar:<WorldCalendar/>,
  activities:<LifeActivity/>,
  memories:<MemoryReview/>,
  wardrobe:<WardrobeSettings/>,
  locations:<VisualWorld/>,
  studio:<><Link className="mb-4 block text-[var(--accent)]" href="/admin/appearance-gallery">Open appearance test gallery</Link><AppearanceStudio/>{process.env.VERCEL_ENV==="preview" && <PhotographyEngine/>}</>,
  models:<details><summary className="cursor-pointer font-semibold">Advanced model controls</summary><ModelSettings/><PhotoModel/></details>,
  notifications:<PushSettings/>,
  appearance:<ThemeSettings/>,
  career:<CareerDirector/>,
  economy:<FictionalEconomy/>,
  usage:<CompanionDelivery mode="usage"/>,
  import:<><KindroidArchive/><CompanionDelivery mode="import"/></>,
  diagnostics:<><LifeActivity diagnostics/><DeliveryDiagnostics/><PhotoDiagnostics/></>,
};

export default async function OwnerSection({params}:{params:Promise<{section:string}>}) {
  const {section} = await params;
  const item = sections.find(candidate=>candidate.id===section);
  if (!item) notFound();
  return <main className="chat-shell user-surface grouped-screen">
    <ScreenHeader large title={item.label} back={{href:"/admin",label:"Back to owner dashboard"}}/>
    <div className="chat-scroll settings-pane">{panels[item.id as keyof typeof panels]}</div>
  </main>;
}
