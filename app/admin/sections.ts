import type {IconName} from "../messenger-ui";

export const sections = [
  {id:"characters",label:"Characters",icon:"profile",detail:"Profiles and character details"},
  {id:"calendar",label:"Calendar and commitments",icon:"calendar",detail:"Plans, invitations and follow-through"},
  {id:"activities",label:"Activities and social life",icon:"pulse",detail:"Recent activities and social interactions"},
  {id:"memories",label:"Memories and relationships",icon:"heart",detail:"Review and correct memories"},
  {id:"wardrobe",label:"Wardrobe and possessions",icon:"wardrobe",detail:"Garments, outfits and belongings"},
  {id:"locations",label:"Locations and environments",icon:"location",detail:"Recurring places and visual references"},
  {id:"studio",label:"Appearance Studio",icon:"photos",detail:"Review identities and reference photos"},
  {id:"models",label:"AI models",icon:"settings",detail:"Conversation and photo providers"},
  {id:"notifications",label:"Notifications",icon:"bell",detail:"Device notifications and proactive delivery"},
  {id:"appearance",label:"Appearance",icon:"appearance",detail:"Light, dark or system theme"},
  {id:"career",label:"Life / Career",icon:"pulse",detail:"Work shifts, pay profiles and milestones"},
  {id:"economy",label:"Fictional finances",icon:"budget",detail:"Character accounts, estimates and entries"},
  {id:"usage",label:"Usage and budget",icon:"budget",detail:"Monthly allowance and reservations"},
  {id:"import",label:"Import and backup",icon:"archive",detail:"Kindroid imports and archived records"},
  {id:"diagnostics",label:"System diagnostics",icon:"pulse",detail:"Background worker activity"},
] satisfies {id:string;label:string;icon:IconName;detail:string}[];
