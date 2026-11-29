type Routine = {
  activity: string;
  location: string;
  outfit: string;
  busy: boolean;
};

const routines = {
  bellaShift: { activity: "Jewelry sales shift", location: "Jewelry store", outfit: "Navy blazer, white blouse and straight black trousers", busy: true },
  bellaDayOff: { activity: "Running errands and browsing vintage shops", location: "Portland neighborhood shops", outfit: "Olive utility jacket, straight jeans and white sneakers", busy: false },
  miaClass: { activity: "College classes and study time", location: "College campus", outfit: "Heather-gray hoodie, washed black jeans and skate shoes", busy: true },
  miaShift: { activity: "Part-time shift", location: "Work", outfit: "Plain black tee, dark straight-leg jeans and black sneakers", busy: true },
  miaDayOff: { activity: "Taking a break and exploring the neighborhood", location: "Near the shared apartment", outfit: "Green crewneck, light denim and white sneakers", busy: false },
} satisfies Record<string, Routine>;

export function socialRoutines(day: string): Record<"Bella" | "Mia", Routine> {
  // The scheduler has already chosen the Portland calendar date.
  const weekday = new Date(day + "T12:00:00Z").getUTCDay();
  return {
    Bella: weekday === 0 || weekday === 1 ? routines.bellaDayOff : routines.bellaShift,
    Mia: weekday === 0 ? routines.miaDayOff : weekday === 6 ? routines.miaShift : routines.miaClass,
  };
}

const sharedHome="Bella and Mia’s apartment";
const atHome:Record<"Bella"|"Mia",Routine>={
  Bella:{activity:"Unwinding at home",location:sharedHome,outfit:"Loose charcoal tee, soft black lounge pants and slippers",busy:false},
  Mia:{activity:"Unwinding at home",location:sharedHome,outfit:"Oversized college sweatshirt, soft gray joggers and slippers",busy:false},
};

export function currentSocialRoutine(character:"Bella"|"Mia",day:string,hour:number):Routine {
  const home=atHome[character];
  if (hour<8 || hour>=23) return {...home,activity:"Sleeping",busy:true};
  if (hour<10 || hour>=18) return home;
  const plan=socialRoutines(day)[character];
  if (!plan.busy) return plan;
  const inShift=character==="Bella" ? hour>=11 && hour<17 : hour>=10 && hour<16;
  return inShift ? plan : home;
}
