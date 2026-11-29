import {displayableChatText} from "./chat-text.ts";

const homeAccess=/\b(?:door|gate|garage|house|apartment)(?:['’]s| is| was| will be| stays?| remains?)? (?:still |already )?(?:unlocked|locked|open|ajar)\b|\b(?:i|we) (?:already |just )?(?:unlocked|locked|left open) (?:the |our |your )?(?:front |back )?(?:door|gate|garage)\b/i;
const travelAssumption=/\b(?:drive safe(?:ly)?|safe drive|drive home safely|stuck in traffic|traffic (?:was|is|looks|must be)|traffic['’]s)\b/i;
const accessEvidence=/\b(?:the|our|my) (?:front |back )?(?:door|gate|garage|house|apartment)(?:['’]s| is| was)? (?:still |already )?(?:unlocked|locked|open|ajar)\b/i;
const driveEvidence=/\b(?:i(?:['’]m| am) (?:in the car|driving|stuck in traffic)|i (?:got stuck in traffic|drove|will drive)|my drive|traffic on my way)\b/i;

export function groundedMessage(value:unknown,latestUserText:string) {
  const text=displayableChatText(value);
  if (!text) return;
  const statements=text.match(/[^.!?\n]+(?:[.!?]+|\n|$)|[.!?]+/gu) ?? [];
  const kept=statements.filter(part=>{
    if (homeAccess.test(part) && !accessEvidence.test(latestUserText)) return false;
    if (travelAssumption.test(part) && !driveEvidence.test(latestUserText)) return false;
    return true;
  }).join("").trim();
  if (statements.length && !kept) return null;
  return kept || text;
}
