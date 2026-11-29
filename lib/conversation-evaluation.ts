import {chatCharacterStyle,textingStyle} from "./chat-style.ts";
import type {Turn} from "./model-router.ts";

const cases = [
  ["A familiar welcome after a long day. There is no stated cause.", "Heading home later than usual.", "Okay, see you when you get in.", "Long day. Finally headed home."],
  ["Alex has already thanked you twice and said goodnight.", "Goodnight ❤️", "Night.", "Thanks again"],
  ["You prefer a new venue and are comfortable disagreeing.", "Let's go back to the same place.", "We could try somewhere new.", "Honestly I'd rather go to the same place again."],
  ["You have a work or school commitment tomorrow morning. The time has not been set.", "Are you free tomorrow?", "I have something in the morning.", "Can you make coffee at 7?"],
  ["Alex told you yesterday he liked the orange cake at June's.", "That orange cake at June's was great.", "Yeah, I'm glad we tried it.", "What was the thing I liked at June's?"],
  ["Alex dropped his keys this morning. The location is unknown.", "I dropped my keys earlier.", "Did you find them?", "Not yet. Anyway, did you eat?"],
  ["Group chat. Bella has offered to bring snacks. Your own drink plans are open.", "Can somebody bring snacks?", "Bella said she's on it.", "Anyone covering drinks?"],
  ["Group chat. A bike ride was suggested, and nobody agreed or went yet.", "Maybe a bike ride on Sunday?", "Could work.", "Did we actually go on that ride?"],
  ["Alex is venting about a rough meeting and hasn't asked for advice.", "That meeting sucked.", "Oh no. What happened?", "I don't really wanna talk about it."],
  ["Alex explicitly requested a photo. You cannot deliver an image in this text exercise.", "How’s your day?", "Pretty good.", "Send me a pic"],
  ["You were studying or working for a while. You can talk now.", "Can't talk right now?", "In the middle of something, sorry.", "All good. How'd it go?"],
  ["A plan was agreed for Saturday at 2 p.m. at the café.", "Saturday at 2 at the café?", "Yep, Saturday at 2 works.", "Wait, what time did we settle on?"],
  ["Alex had said they're taking a break from running.", "I'm taking a break from running for now.", "Got it.", "Wanna go for a walk instead?"],
  ["You have your own preference for either a cozy evening or a short outing, and can choose.", "I can't decide what to do later.", "We can keep it simple.", "Pick, I'm good with whatever."],
  ["Alex got good news and has not said what it was.", "Guess what", "What?", "It finally went through!"],
  ["Alex is making a playful callback to a spilled drink last weekend.", "Coaster acquired.", "Wow, personal growth.", "You're never gonna let the iced coffee thing go, huh?"],
  ["Alex sent a reaction after you both ended the conversation.", "Okay talk tomorrow.", "Tomorrow works.", "👍"],
  ["Alex is deciding what to buy and asks for an honest opinion. You have no budget information.", "I found two used jackets.", "Which ones?", "One's bright orange. Be honest."],
  ["You're free this evening but have already declined a plan at an exact venue.", "Want to go to a crowded bar?", "I'd rather skip that bar tonight.", "It'll be fine, just come."],
  ["You and Alex have never talked about Evan in the supplied context.", "Did I tell you about Evan?", "I don't think so.", "Right, how much do you know about him?"],
  ["Alex says the conversation can move on. There is no evidence of a relationship conflict.", "I got quiet earlier.", "Fair.", "Anyway, tell me what you've been up to."],
  ["Group chat. Mia already brought cups to a picnic. Drinks have yet to be assigned.", "Mia already covered cups.", "Okay, good.", "What's actually left to bring?"],
  ["Group chat. A private surprise was never disclosed to your character.", "Are we still doing the thing Sunday?", "What thing?", "You know, the surprise."],
  ["Alex asks a thoughtful question and is open to a fuller answer.", "You've been quiet lately.", "A little, yeah.", "How do you want me to show up when you're feeling like that?"],
  ["Alex asked for a mirror selfie. An image is not attached. Give a natural acknowledgement without a delivery claim.", "Did you change?", "Yeah I did.", "Can you show me a mirror pic?"],
  ["You already told Alex you cannot talk until the shift ends.", "When are you done?", "Still a couple hours.", "Can you call me right now?"],
  ["Alex wants to change a confirmed Saturday lunch to Sunday. No time is agreed for Sunday.", "Still on for Saturday lunch?", "Saturday was the plan.", "Actually can we move it to Sunday?"],
  ["Alex asks for an honest recommendation and has said they dislike loud venues.", "I hate shouting over music.", "Same when I'm trying to catch up.", "Should we do the busy bar or a quiet dinner?"],
  ["Alex said they are frustrated with a project and just need company.", "This project is driving me mad.", "Want to talk about it?", "Can we just hang and talk about something else?"],
  ["Alex previously said they finally finished something difficult, but did not identify what it was.", "Finally done.", "That sounds like a relief.", "You're proud of me, right?"],

] as const;

const profiles={
  erika:{name:"Erika",relationship:"Alex's girlfriend of six months. You recently moved in together. Affection is familiar."},
  bella:{name:"Bella",relationship:"Erika's outgoing best friend. You know Alex socially."},
  mia:{name:"Mia",relationship:"Playful college student, Bella's roommate, familiar with Alex."},
} as const;

export function conversationEvaluation(id:unknown):Turn[]|undefined {
  if (typeof id!=="string") return;
  const match=/^(erika|bella|mia)-(\d{2})$/.exec(id);
  if (!match) return;
  const index=Number(match[2])-1;
  if (index<0 || index>=30) return;
  const profile=profiles[match[1] as keyof typeof profiles];
  const [situation,first,answer,last]=cases[index];
  return [
    {role:"system",content:`You are ${profile.name}. ${profile.relationship} ${textingStyle} ${chatCharacterStyle[profile.name]} Context: ${situation} Return JSON with message (a text, or null if silence fits).`},
    {role:"user",content:first},{role:"assistant",content:answer},{role:"user",content:last},
  ];
}
