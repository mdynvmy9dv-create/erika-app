import type {PhotoMoment,PhotoPlan} from "../phone-photography.ts";

export interface ResolvedPhotoScene {
  triggerToken:string;
  cameraAndFraming:string;
  subjectActionAndPose:string;
  attireAndAppearance:string;
  environment:string;
}

const places:Record<string,RegExp>={
  bedroom:/\b(?:bedroom|in (?:your |the |my |our )?bed|on (?:the |your |my |our )?bed)\b/i,
  bathroom:/\b(?:bathroom|restroom|shower)\b/i,
  kitchen:/\bkitchen\b/i, gym:/\bgym\b(?! (?:clothes|outfit|wear))/i,
  pool:/\bpool(?:side)?\b/i, beach:/\bbeach\b/i,
  campus:/\bcampus\b/i, car:/\b(?:in|inside) (?:your |the |a )?car\b|^car$/i, trail:/\btrail\b/i, rooftop:/\brooftop\b/i, courtyard:/\bcourtyard\b/i, park:/\bpark\b/i,
  office:/\boffice\b/i, library:/\blibrary\b/i, classroom:/\bclassroom\b/i, lockerRoom:/\blocker room\b/i, studio:/\b(?:at|in|inside) (?:the |your |a )?studio\b|^studio$/i, livingRoom:/\bliving room\b/i, coffeeShop:/\bcoffee shop\b/i,
};
export function requestedPlaces(request:string) {
  const known=Object.keys(places).filter(place=>places[place].test(request));
  const named=/\b(?:go to|head to|at|inside) (?:the |your |our |a |an )?([a-z][a-z -]{1,60}?)(?=\s+(?:and|while|with|wearing|after|before|in a)\b|[,.!?]|$)/ig;
  for (const match of request.matchAll(named)) {
    const place=match[1].trim().toLowerCase();
    if (!/^(?:eye level|arm.s length|night|home plate|the camera|camera|me)$/.test(place) &&
        !known.some(key=>places[key].test(match[0]))) known.push(place);
  }
  return known;
}
export function matchesLocation(location:string,requested:string[]) {
  return requested.every(place=>places[place] ? places[place].test(location) : location.toLowerCase().includes(place));
}
export function needsArchive(moment:PhotoMoment) {
  const outside=/\b(campus|courtyard|workplace|coffee shop|classroom|trail|office|store)\b/i.test(moment.location);
  const privateAttire=/\b(lingerie|underwear|thong|black lace|pajamas)\b/i.test(moment.request);
  return !matchesLocation(moment.location,requestedPlaces(moment.request)) || (outside && privateAttire && !garmentMatches(moment));
}
function garmentMatches(moment:PhotoMoment) {
  const requested=moment.request.match(garments) ?? [];
  return requested.length>0 && requested.every(item=>moment.outfit.toLowerCase().includes(item.toLowerCase()));
}
function sentence(value:string) {
  const clean=value.trim().replace(/[.,;:!?\s]+$/,"");
  return clean ? clean[0].toUpperCase()+clean.slice(1)+"." : "";
}
export function renderPhotoScene(scene:ResolvedPhotoScene, lines=[scene.cameraAndFraming,scene.subjectActionAndPose,scene.attireAndAppearance,scene.environment]) {
  return (scene.triggerToken ? scene.triggerToken+", " : "")+[...new Set([...lines,"26mm main camera, deep focus with crisp detail throughout the scene"].map(sentence).filter(Boolean))].join(" ").replace(/\bbackground\b/gi,"surroundings");
}
const garments=/\b(?:(?:fitted|tight|opaque|navy|black|white|gray|grey|blue|red|green|denim|lace|athletic|long-sleeve|one-piece|full-coverage|mini|silk)\s+)*(?:black lace|yoga pants|leggings|jeans|shorts|pants|bra|briefs|underwear|thong|pajamas|lingerie|swimsuit|bikini|shirt|dress|jacket|hoodie|top|sweater)\b/gi;
function requestsNoClothing(request:string) {
  const normalized=request.toLowerCase().replace(/[’‘]/g,"'");
  // A colour, a negated state, and "nothing but a dress" describe different outfits.
  const clauses=normalized.split(/[,;.!?]|\bbut(?=\s+(?:not|keep|make))\b/);
  return clauses.some(clause=>{
    if (/\b(?:not|never)\s+(?:(?:fully|completely)\s+)?(?:nude|naked)\b/.test(clause)) return false;
    return /\b(?:without wearing anything|wearing (?:nothing|no (?:clothes|clothing))|without (?:any )?(?:clothes|clothing)|no clothes on|nothing on)\b(?!\s+(?:but|except|under|over|on top|else))/.test(clause) ||
      /\b(?:completely|fully|totally) (?:nude|naked)\b/.test(clause) ||
      /\b(?:naked)\b|\bnude(?=\s*(?:$|standing|sitting|in front|in the|at home|by the|mirror selfie))/.test(clause);
  });
}

export function requestedAttire(request:string) {
  const included:string[]=[], excluded:string[]=[];
  let previousEnd=0, negative=false;
  for (const item of request.matchAll(garments)) {
    const between=request.slice(previousEnd,item.index);
    if (/\b(?:without|no|neither|not wearing|take off|remove|skip|leave off)\s+(?:wearing\s+)?(?:(?:a|an|the|any|your|her|my)\s+)?$/i.test(between)) negative=true;
    else if (!/^[\s,]*(?:(?:and|or|nor)\s+)?(?:(?:a|an|the|your|her)\s+)?$/i.test(between)) negative=false;
    (negative ? excluded : included).push(item[0].toLowerCase());
    previousEnd=item.index+item[0].length;
  }
  return {included,excluded,noClothing:requestsNoClothing(request)};
}

export function resolveVisualScene(moment:PhotoMoment,plan:PhotoPlan,triggerToken="",details:Record<string,string|undefined>={}):ResolvedPhotoScene {
  if (needsArchive(moment)) throw Error("Requested setting requires archive lookup.");
  const person=plan.subject==="character";
  const camera={front:"Front-camera selfie at arm’s length",mirror:"Mirror selfie with the phone beside her face",
    rear:person?"A photograph taken with a propped phone on a timer":"A rear-camera photograph",
    friend:"A photograph taken by a companion",candid:"A candid phone photograph"}[plan.camera];
  const framing=plan.framing==="full-length"?"full-length framing, with the entire head and both feet inside the frame and ground visible below":plan.framing+" framing";
  const {included,excluded,noClothing}=requestedAttire(moment.request);
  const clothes=noClothing ? "" : included.join(" and ") || (excluded.length ? "" :
    (/gym clothes/i.test(moment.request)?"athletic clothing and trainers":moment.outfit || details.clothing));
  const object=moment.request.match(/\b(?:coffee|meal|car|flowers|food|lunch|breakfast|dinner|books|shoes)\b/i)?.[0];
  const action=moment.request.match(/\b(?:standing|sitting|kneeling|walking|running|lifting|cooking|lying|laying)\b/i)?.[0];
  const posture=action && (action.toLowerCase()==="laying"?"lying":action.toLowerCase());
  const bed=posture && /\b(?:in|on) (?:the |your )?bed\b/i.test(moment.request) ? " on the bed" : "";
  const place=safePlace(moment.location);
  const safe=(s:string|undefined)=>s && !/\b(send me|picture of you|go to|requested details|subject pose|setting:)\b/i.test(s)?s.trim():"";
  return {triggerToken:person?triggerToken:"",cameraAndFraming:camera+" in "+framing,
    subjectActionAndPose:person?[plan.pose && "She is "+plan.pose,action ? "She is "+posture+bed : (!plan.pose && safe(moment.activity)),safe(details.expression),safe(details.gaze)].filter(Boolean).map(s=>sentence(String(s))).join(" "):(object?"The "+object.toLowerCase()+" is the subject, with no person in frame":"The surroundings are visible with no person in frame"),
    attireAndAppearance:person?[noClothing ? "She is completely naked" : "",safe(clothes) && "She wears "+safe(clothes),!noClothing && excluded.length ? "She is without "+excluded.join(" or ") : "",plan.framing==="close"?"Her visible face in clear focus shows natural skin texture":"Her skin shows natural texture, realistic pores and subtle sheen, with fine hair strands in focus"].filter(Boolean).map(sentence).join(" "):"",
    environment:[safe(place) && "The photograph is set in "+safe(place), moment.hour===undefined?"Directional available light":/courtyard|park|trail|beach|outdoor/i.test(moment.location)?(moment.hour>=7 && moment.hour<18?"Natural daylight":"Ambient outdoor light"):(moment.hour>=7 && moment.hour<18?"Directional window light":"Directional indoor lighting")].filter(Boolean).map(sentence).join(" ")};
}


function safePlace(location:string) {
  const place=location.trim();
  if (/^(bedroom|bathroom|kitchen|campus courtyard|living room|gym)$/i.test(place)) return "the "+place.toLowerCase();
  return place;
}
