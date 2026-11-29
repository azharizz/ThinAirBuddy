// Night lows for the planned stops (F5, PRODUCT.md §6.16): fetched automatically on signal, cached for offline.
// Open-Meteo: no key, `elevation` corrects the forecast to the village's height. Data CC BY 4.0 (attribution in About).
// Only public place coordinates are sent (village positions from the plan), never the person or their trail.
export type Weather = { savedAt: number; source: 'open-meteo' | 'sim'; nights: { place: string; date: string; lowC: number }[] };

export async function fetchNightLows(places: { name: string; lat: number; lng: number; altM: number | null }[], now: number, fetchFn: typeof fetch = fetch): Promise<Weather | null> {
  try {
    const q = (k: (p: typeof places[0]) => string | number) => places.map(k).join(',');
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${q(p => p.lat.toFixed(3))}&longitude=${q(p => p.lng.toFixed(3))}`
      + (places.every(p => p.altM != null) ? `&elevation=${q(p => p.altM!)}` : '') + '&daily=temperature_2m_min&timezone=auto&forecast_days=7';
    const r = await fetchFn(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const j = await r.json();
    const list = (Array.isArray(j) ? j : [j]) as { daily?: { time: string[]; temperature_2m_min: (number | null)[] } }[];
    const nights = list.flatMap((x, i) => (x.daily?.time ?? []).map((date, k) => ({ place: places[i].name, date, lowC: x.daily!.temperature_2m_min[k] }))
      .filter((n): n is { place: string; date: string; lowC: number } => typeof n.lowC === 'number').map(n => ({ ...n, lowC: Math.round(n.lowC) })));
    return nights.length ? { savedAt: now, source: 'open-meteo', nights } : null;
  } catch { return null; }
}
