// Night lows for the planned stops (F5, PRODUCT.md §6.16) as a live forecast: fetched automatically on signal (every 3 h
// and whenever the plan's places change), cached for offline, and compared with the previous forecast so a guide sees
// when a night turned colder (or warmer) than first forecast. Open-Meteo: no key, `elevation` corrects the forecast to
// the village's height. Data CC BY 4.0 (attribution in About). Only public place coordinates are sent, never people.
// Mirrored in android/.../features/Weather.kt.

/** One night at one place. prevC/prevAt: the earlier forecast for the same night, kept while it differs by CHANGE_C or more. */
export type Night = { place: string; date: string; lowC: number; prevC?: number; prevAt?: number };
export type Weather = {
  savedAt: number; source: 'open-meteo' | 'sim'; nights: Night[];
  /** Temperature at the time of the fetch, per place (the oxygen gauge correction uses it while fresh). */
  now?: { place: string; tempC: number }[];
  /** The places asked for, so a plan change triggers a new fetch. */
  key?: string;
};
export type WxPlace = { name: string; lat: number; lng: number; altM: number | null };

export const CHANGE_C = 3;          // a forecast change worth telling the guide about
export const REFRESH_MS = 3 * 3_600_000;
export const STALE_MS = 48 * 3_600_000; // older than this, shown greyed: the forecast may be out of date
export const NOW_FRESH_MS = 3 * 3_600_000; // "temperature now" is only trusted this long
export const FORECAST_DAYS = 16;
export const placesKey = (places: WxPlace[]) => places.map(p => `${p.name}@${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).join('|');

export async function fetchForecast(places: WxPlace[], now: number, fetchFn: typeof fetch = fetch): Promise<Weather | null> {
  if (!places.length) return null;
  try {
    const q = (k: (p: WxPlace) => string | number) => places.map(k).join(',');
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${q(p => p.lat.toFixed(3))}&longitude=${q(p => p.lng.toFixed(3))}`
      + (places.every(p => p.altM != null) ? `&elevation=${q(p => p.altM!)}` : '')
      + `&daily=temperature_2m_min&current=temperature_2m&timezone=auto&forecast_days=${FORECAST_DAYS}`;
    const r = await fetchFn(url, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return null;
    const j = await r.json();
    const list = (Array.isArray(j) ? j : [j]) as { daily?: { time: string[]; temperature_2m_min: (number | null)[] }; current?: { temperature_2m?: number | null } }[];
    const nights = list.flatMap((x, i) => (x.daily?.time ?? []).map((date, k) => ({ place: places[i].name, date, lowC: x.daily!.temperature_2m_min[k] }))
      .filter((n): n is { place: string; date: string; lowC: number } => typeof n.lowC === 'number').map(n => ({ ...n, lowC: Math.round(n.lowC) })));
    const cur = list.flatMap((x, i) => typeof x.current?.temperature_2m === 'number' ? [{ place: places[i].name, tempC: Math.round(x.current.temperature_2m) }] : []);
    return nights.length ? { savedAt: now, source: 'open-meteo', nights, now: cur, key: placesKey(places) } : null;
  } catch { return null; }
}

/** New forecast + the one before: each night keeps the earlier value while the change is CHANGE_C or more. */
export function mergeForecast(old: Weather | null, fresh: Weather): Weather {
  if (!old || old.source !== 'open-meteo') return fresh;
  const before = new Map(old.nights.map(n => [`${n.place}|${n.date}`, n]));
  return { ...fresh, nights: fresh.nights.map(n => {
    const o = before.get(`${n.place}|${n.date}`);
    if (!o) return n;
    if (Math.abs(o.lowC - n.lowC) >= CHANGE_C) return { ...n, prevC: o.lowC, prevAt: old.savedAt };
    if (o.prevC != null && Math.abs(o.prevC - n.lowC) >= CHANGE_C) return { ...n, prevC: o.prevC, prevAt: o.prevAt };
    return n;
  }) };
}

const norm = (s: string) => s.replace(/\s*\(.*\)/, '').trim().toLowerCase();
/** The forecast night for a place and date (YYYY-MM-DD, local), or null. */
export const nightAt = (w: Weather | null, place: string | null | undefined, date: string): Night | null =>
  !w || !place ? null : w.nights.find(n => n.date === date && norm(n.place) === norm(place)) ?? null;
/** The last date the saved forecast covers (a trip further out shows "forecast from …"). */
export const lastForecastDate = (w: Weather | null) => w?.nights.reduce((m, n) => n.date > m ? n.date : m, '') || null;
/** "Colder than the earlier forecast: −8 → −13 °C" (or warmer), or null. */
export function changeText(n: Night | null): string | null {
  if (!n || n.prevC == null) return null;
  return `${n.lowC < n.prevC ? 'Colder' : 'Warmer'} than the earlier forecast: ${n.prevC} → ${n.lowC} °C`;
}
