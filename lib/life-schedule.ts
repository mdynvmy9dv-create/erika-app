const portlandClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
});

export const lifeBudget = { contextBytes: 12000, outputTokens: 500, timeoutMs: 35000 };
export function portlandTime(now: Date) {
  const parts = Object.fromEntries(portlandClock.formatToParts(now).map(({type,value}) => [type,value]));
  const hour = Number(parts.hour);
  return { day: [parts.year, parts.month, parts.day].join("-"), hour };
}

export function lifeWindow(now: Date) {
  const {day, hour} = portlandTime(now);
  return {day, active:hour >= 9 && hour < 20};
}
