// Real map data (F7): OpenStreetMap vector tiles (Protomaps extracts, one small file per route area, /maps/*.pmtiles).
// Online: read straight from the server (range requests). Offline: "Download map" saves the whole file on this device
// (Cache Storage); the map then works with no signal. Outside our areas, with signal: OpenStreetMap's standard tiles
// (light interactive use, allowed by its tile policy; never pre-downloaded). No data at all: the app's drawn map.
import routesData from '../../../shared/routes/routes.json';

export type MapArea = { id: string; file: string; bbox: [number, number, number, number]; bytes: number };
export const AREAS: MapArea[] = Object.entries(routesData.maps as Record<string, unknown>)
  .filter(([k]) => k !== '_about').map(([id, v]) => ({ id, ...(v as Omit<MapArea, 'id'>) }));

const CACHE = 'tab-maps-v1';
const inside = (a: MapArea, p: { lat: number; lng: number }) => p.lng >= a.bbox[0] && p.lng <= a.bbox[2] && p.lat >= a.bbox[1] && p.lat <= a.bbox[3];
/** The map area holding this point, or null. */
export const areaAt = (p: { lat: number; lng: number } | null | undefined) => (p ? AREAS.find(a => inside(a, p)) ?? null : null);
/** The area that holds most of these points (a plan's places). */
export function areaFor(pts: { lat: number; lng: number }[]): MapArea | null {
  let best: MapArea | null = null, n = 0;
  for (const a of AREAS) { const k = pts.filter(p => inside(a, p)).length; if (k > n) { best = a; n = k; } }
  return best;
}

// ---------- offline copies (Cache Storage), known synchronously after start ----------
const saved = new Set<string>();
const subs = new Set<() => void>();
export const onMapsChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const changed = () => subs.forEach(f => f());
export const isSaved = (a: MapArea | null) => !!a && saved.has(a.file);
export const mapsReady: Promise<void> = (async () => {
  try { const c = await caches.open(CACHE); for (const r of await c.keys()) saved.add(new URL(r.url).pathname.split('/').pop()!); changed(); } catch { /* no Cache Storage */ }
})();

/** Download one area for offline use. Also loads the map code once, so the service worker keeps it for airplane mode. */
export async function downloadArea(a: MapArea, onProgress?: (pct: number) => void): Promise<boolean> {
  try {
    void import('../ui/RealMap');
    const r = await fetch(`/maps/${a.file}`, { cache: 'no-store' });
    if (!r.ok || !r.body) return false;
    const total = Number(r.headers.get('content-length')) || a.bytes, reader = r.body.getReader(), parts: BlobPart[] = [];
    for (let got = 0; ;) {
      const { done, value } = await reader.read(); if (done) break;
      parts.push(value); got += value.length; onProgress?.(Math.min(100, Math.round(100 * got / total)));
    }
    const blob = new Blob(parts, { type: 'application/octet-stream' });
    // Only a real map file is saved: a PMTiles archive starts with "PMTiles" (a missing file can come back as a web page).
    if (new TextDecoder().decode(await blob.slice(0, 7).arrayBuffer()) !== 'PMTiles') return false;
    await (await caches.open(CACHE)).put(`/maps/${a.file}`, new Response(blob));
    saved.add(a.file); changed(); return true;
  } catch { return false; }
}
export async function deleteArea(a: MapArea) { try { await (await caches.open(CACHE)).delete(`/maps/${a.file}`); } catch { /* gone */ } saved.delete(a.file); changed(); }
/** The saved file, for the offline map. */
export async function savedFile(a: MapArea): Promise<File | null> {
  try { const r = await (await caches.open(CACHE)).match(`/maps/${a.file}`); return r ? new File([await r.blob()], `offline-${a.file}`) : null; } catch { return null; }
}

export type MapSource = { kind: 'offline'; area: MapArea } | { kind: 'online'; area: MapArea } | { kind: 'osm' } | null;
/** Which map to draw around this point: the saved area, else the area online, else OSM online, else none (drawn map). */
export function mapSource(p: { lat: number; lng: number } | null | undefined, online: boolean): MapSource {
  const a = areaAt(p);
  if (a && saved.has(a.file)) return { kind: 'offline', area: a };
  if (!online) return null;
  return a ? { kind: 'online', area: a } : { kind: 'osm' };
}
