// Open-Meteo place search + elevation (no key; free tier, attribution "Weather data by Open-Meteo.com", CC BY 4.0).
// Only the typed place name or a public point is sent, never a person or their trail.
import type { GeoHit, GeoPort } from '../ports';

const get = async (url: string) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`http ${r.status}`);
  return r.json();
};

export class OpenMeteoGeo implements GeoPort {
  async search(q: string, lang: string): Promise<GeoHit[]> {
    const j = await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=${lang}&format=json`);
    const rows = (j.results ?? []) as { name: string; latitude: number; longitude: number; elevation?: number; admin1?: string; admin2?: string; country?: string }[];
    if (!rows.length) return [];
    // The gazetteer's own elevation can be far off (a town's listed height vs the ground): the 90 m elevation grid decides.
    const dem = await this.elevation(rows.map(r => ({ lat: r.latitude, lng: r.longitude }))).catch(() => rows.map(() => null));
    return rows.map((r, i) => ({ name: r.name, region: [r.admin2, r.admin1, r.country].filter((x, k, a) => x && a.indexOf(x) === k).join(', '), lat: +r.latitude.toFixed(5), lng: +r.longitude.toFixed(5),
      altM: dem[i] ?? (typeof r.elevation === 'number' ? Math.round(r.elevation) : null) }));
  }
  async elevation(pts: { lat: number; lng: number }[]): Promise<(number | null)[]> {
    if (!pts.length) return [];
    const j = await get(`https://api.open-meteo.com/v1/elevation?latitude=${pts.map(p => p.lat.toFixed(5)).join(',')}&longitude=${pts.map(p => p.lng.toFixed(5)).join(',')}`);
    return ((j.elevation ?? []) as (number | null)[]).map(e => typeof e === 'number' && !Number.isNaN(e) ? Math.round(e) : null);
  }
}
