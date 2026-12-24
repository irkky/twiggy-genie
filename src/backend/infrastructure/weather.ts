import { z } from "zod";
import { cities } from "../../shared/constants/cities";
import { weatherTTL, type Weather } from "../../shared/recommendations";

const forecast = z.object({
  current: z.object({
    temperature_2m: z.number().min(-90).max(65),
    weather_code: z.number().int().min(0).max(99),
  }),
});
async function read(city: keyof typeof cities): Promise<Weather | null> {
  const [latitude, longitude] = cities[city];
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: "temperature_2m,weather_code",
  }).toString();
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(1200),
      cache: "no-store",
      redirect: "error",
    });
    if (!res.ok) return null;
    const {
      current: { temperature_2m: t, weather_code: code },
    } = forecast.parse(await res.json());
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95)
      return "rain";
    return t >= 32 ? "hot" : t <= 18 ? "cold" : "pleasant";
  } catch {
    return null;
  }
}
// One pending request per city, including a short backoff on provider failure.
const cache = new Map<
  string,
  { expires: number; value: Promise<Weather | null> }
>();
export function cityWeather(city: string): Promise<Weather | null> {
  if (process.env.WEATHER_DISABLED === "true" || !Object.hasOwn(cities, city))
    return Promise.resolve(null);
  const prior = cache.get(city);
  if (prior && prior.expires > Date.now()) return prior.value;
  const entry = {
    expires: Date.now() + weatherTTL,
    value: read(city as keyof typeof cities),
  };
  cache.set(city, entry);
  entry.value.then((v) => {
    if (!v) entry.expires = Date.now() + 60_000;
  });
  return entry.value;
}
