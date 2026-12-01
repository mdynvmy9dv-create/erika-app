type ForecastOptions={pointRevalidate?:number;forecastRevalidate?:number};
const headers={"User-Agent":"Erika virtual phone (github.com/mdynvmy9dv-create/erika-app)",Accept:"application/geo+json"};

export async function portlandWeatherPeriods<T>(kind:"hourly"|"daily",options:ForecastOptions={}):Promise<T[]> {
  function request(url:string,revalidate:number|undefined) {
    const init={headers,redirect:"error" as const,signal:AbortSignal.timeout(5000),
      ...(revalidate ? {next:{revalidate}} : {})};
    return fetch(url,init);
  }
  const point=await request("https://api.weather.gov/points/45.5152,-122.6784",options.pointRevalidate);
  if (!point.ok) throw Error("Weather grid unavailable.");
  const properties=(await point.json()).properties;
  const endpoint=kind==="hourly" ? properties?.forecastHourly : properties?.forecast;
  const expected=kind==="hourly"
    ? /^https:\/\/api\.weather\.gov\/gridpoints\/[A-Z]{3}\/\d+,\d+\/forecast\/hourly$/
    : /^https:\/\/api\.weather\.gov\/gridpoints\/[A-Z]{3}\/\d+,\d+\/forecast$/;
  if (typeof endpoint!=="string" || !expected.test(endpoint)) throw Error("Unexpected weather grid URL.");
  const forecast=await request(endpoint,options.forecastRevalidate);
  if (!forecast.ok) throw Error("Weather forecast unavailable.");
  const periods=(await forecast.json()).properties?.periods;
  if (!Array.isArray(periods)) throw Error("Weather forecast invalid.");
  return periods;
}
