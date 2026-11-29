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
