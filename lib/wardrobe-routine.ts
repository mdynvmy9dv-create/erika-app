import {portlandTime} from "./life-schedule.ts";
import type {Wear} from "./wardrobe.ts";

export function clothingActivity(now: Date): {day:string; occasion:Wear["occasion"]; reason:string} {
  const {day, hour} = portlandTime(now);
  const weekday = new Date(day + "T12:00:00Z").getUTCDay();
  if (hour < 7 || hour >= 22) return {day,occasion:"lounge",reason:"Bedtime"};
  if (hour < 9) return {day,occasion:"lounge",reason:"Relaxing at home"};
  if (hour < 15) return weekday >= 1 && weekday <= 5 ?
    {day,occasion:"work",reason:"Coffee-shop shift"} : {day,occasion:"casual",reason:"Weekend errands"};
  if (hour < 18 && [1,3,5].includes(weekday)) return {day,occasion:"gym",reason:"Scheduled gym session"};
  if (hour >= 18 && [5,6].includes(weekday)) return {day,occasion:"evening",reason:"Scheduled evening outing"};
  return {day,occasion:"lounge",reason:"Back home to unwind"};
}

type WeatherPeriod = {startTime:string; endTime:string; temperature:number; temperatureUnit:string; probabilityOfPrecipitation?:{value:number|null}};
let cached: {expires:number; periods:WeatherPeriod[]} | undefined;

export async function portlandOutfitWeather(now:Date):Promise<string> {
  try {
    if (!cached || now.getTime() >= cached.expires) {
      const headers = {"User-Agent":"Erika wardrobe staging (github.com/mdynvmy9dv-create/erika-app)",Accept:"application/geo+json"};
      const options = {headers, redirect:"error" as const, signal:AbortSignal.timeout(5000)};
      const point = await fetch("https://api.weather.gov/points/45.5152,-122.6784", options);
      if (!point.ok) return "";
      const hourly = (await point.json()).properties?.forecastHourly;
      if (typeof hourly !== "string" || !/^https:\/\/api\.weather\.gov\/gridpoints\/[A-Z]{3}\/\d+,\d+\/forecast\/hourly$/.test(hourly)) return "";
      const forecast = await fetch(hourly, options);
      if (!forecast.ok) return "";
      const periods = (await forecast.json()).properties?.periods;
      if (!Array.isArray(periods)) return "";
      cached = {expires:now.getTime()+30*60_000,periods};
    }
    const period = cached.periods.find(p=>Date.parse(p.startTime)<=now.getTime() && Date.parse(p.endTime)>now.getTime());
    if (!period || !Number.isFinite(period.temperature)) return "";
    if ((period.probabilityOfPrecipitation?.value ?? 0) >= 55) return "wet";
    return period.temperature >= (period.temperatureUnit === "C" ? 18 : 65) ? "warm" : "cool";
  } catch {
    return "";
  }
}
