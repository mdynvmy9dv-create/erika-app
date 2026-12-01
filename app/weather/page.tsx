import {ScreenHeader} from "../messenger-ui";

import {portlandWeatherPeriods} from "@/lib/portland-forecast";
import {Suspense} from "react";

type ForecastPeriod={number:number;name:string;temperature:number;temperatureUnit:string;shortForecast:string};

async function PortlandForecast() {
  const periods=await portlandWeatherPeriods<ForecastPeriod>("daily",{pointRevalidate:86400,forecastRevalidate:1800}).then(rows=>rows.slice(0,6)).catch(()=>[]);
  return <section className="ios-list">
    {!periods.length && <p role="status">Forecast unavailable right now. Check again later.</p>}
    {periods.map(period=><article key={period.number} className="ios-list-row">
      <div className="min-w-0"><h2 className="font-semibold">{period.name}</h2><p>{period.shortForecast}</p></div>
      <strong className="shrink-0 text-xl">{period.temperature}°{period.temperatureUnit}</strong>
    </article>)}
    <a className="weather-source text-sm underline" href="https://www.weather.gov/pqr/">National Weather Service</a>
  </section>;
}

export default function Weather() {
  return <main className="chat-shell user-surface grouped-screen">
    <ScreenHeader large title="Weather" back={{href:"/",label:"Back to Home Screen"}}/>
    <div className="chat-scroll space-y-4">
      <div className="ios-group weather-heading">
        <h2 className="text-2xl font-semibold">Portland, Oregon</h2>
        <p>Forecast for the characters’ home city</p>
      </div>
      <Suspense fallback={<p role="status">Loading forecast…</p>}><PortlandForecast/></Suspense>
    </div>
  </main>;
}
