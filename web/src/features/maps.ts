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

export type MapSource = { kind: 'offline'; area: MapArea } | { kind: 'online'; area: MapArea } | { kind: 'ofm-offline'; custom: CustomArea } | { kind: 'ofm' } | { kind: 'osm' } | null;
/**
 * Which map to draw around this point: a saved bundled area, else a saved area of your own plan (any place in the world),
 * else with signal the bundled area online or OpenFreeMap online, else none (the drawn map). 'osm' (raster with names) is
 * only for picking a spot on the map.
 */
export function mapSource(p: { lat: number; lng: number } | null | undefined, online: boolean): MapSource {
  const a = areaAt(p);
  if (a && saved.has(a.file)) return { kind: 'offline', area: a };
  const c = customAt(p);
  if (c) return { kind: 'ofm-offline', custom: c };
  if (!online) return null;
  return a ? { kind: 'online', area: a } : { kind: 'ofm' };
}

// ---------- any area in the world: OpenFreeMap vector tiles for the plan's own area ----------
// OpenFreeMap terms (openfreemap.org/tos): an app may let users download areas for offline use if each download is at
// most 3,000 tiles and 50 MB, with at most 4 parallel requests, started by the user; larger trips are several downloads.
// Tiles are OpenMapTiles schema (© OpenMapTiles © OpenStreetMap contributors); the style is shared/ui/ofm-style.json.
export const OFM = { maxTiles: 3000, maxBytes: 50e6, parallel: 4, minZ: 5, maxZ: 14, floorZ: 11, marginKm: 8, estTileBytes: 7_000 };
export type Box = [number, number, number, number]; // west, south, east, north
export type CustomArea = { id: string; box: Box; maxZ: number; tiles: number; bytes: number; savedAt: number };
const OFM_CACHE = 'tab-maps-ofm-v1', OFM_LIST = '/ofm/areas.json';

const tx = (lng: number, z: number) => Math.min(2 ** z - 1, Math.max(0, Math.floor((lng + 180) / 360 * 2 ** z)));
const ty = (lat: number, z: number) => { const r = Math.max(-85, Math.min(85, lat)) * Math.PI / 180; return Math.min(2 ** z - 1, Math.max(0, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z))); };
/** The tiles covering a box at zoom minZ..maxZ. */
export function tilesFor(b: Box, maxZ: number, minZ = OFM.minZ): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let z = minZ; z <= maxZ; z++) for (let x = tx(b[0], z); x <= tx(b[2], z); x++) for (let y = ty(b[3], z); y <= ty(b[1], z); y++) out.push([z, x, y]);
  return out;
}
const countTiles = (b: Box, maxZ: number) => { let n = 0; for (let z = OFM.minZ; z <= maxZ; z++) n += (tx(b[2], z) - tx(b[0], z) + 1) * (ty(b[1], z) - ty(b[3], z) + 1); return n; };
/** The deepest zoom (<= 14) that keeps one download within the tile limit, or null if even zoom 11 is too big. */
export function fitZoom(b: Box): number | null { for (let z = OFM.maxZ; z >= OFM.floorZ; z--) if (countTiles(b, z) <= OFM.maxTiles) return z; return null; }
const pad = (b: Box, km: number): Box => { const dLat = km / 111, dLng = km / (111 * Math.max(0.2, Math.cos((b[1] + b[3]) / 2 * Math.PI / 180))); return [b[0] - dLng, b[1] - dLat, b[2] + dLng, b[3] + dLat]; };
const boxOf = (pts: { lat: number; lng: number }[]): Box => [Math.min(...pts.map(p => p.lng)), Math.min(...pts.map(p => p.lat)), Math.max(...pts.map(p => p.lng)), Math.max(...pts.map(p => p.lat))];
const idOf = (b: Box) => b.map(v => v.toFixed(3)).join('_');
/**
 * The plan's places (in order) as one or more download areas: consecutive places share an area while it still fits the
 * per-download limit at zoom >= 12 (trail detail); a long trip becomes several areas, each its own user-started download.
 */
export function planAreas(pts: { lat: number; lng: number }[]): { id: string; box: Box; maxZ: number; tiles: number; estBytes: number }[] {
  const out: { id: string; box: Box; maxZ: number; tiles: number; estBytes: number }[] = [];
  let group: { lat: number; lng: number }[] = [];
  const close = () => { if (!group.length) return; const box = pad(boxOf(group), OFM.marginKm), z = fitZoom(box) ?? OFM.floorZ, tiles = countTiles(box, z);
    out.push({ id: idOf(box), box, maxZ: z, tiles, estBytes: tiles * OFM.estTileBytes }); group = []; };
  for (const p of pts) {
    const next = [...group, p], z = fitZoom(pad(boxOf(next), OFM.marginKm));
    if (group.length && (z == null || z < 12)) close();
    group.push(p);
  }
  close();
  return out;
}

let customs: CustomArea[] = [];
export const customAreas = () => customs;
export const customSaved = (id: string) => customs.some(a => a.id === id);
const inBox = (b: Box, p: { lat: number; lng: number }) => p.lng >= b[0] && p.lng <= b[2] && p.lat >= b[1] && p.lat <= b[3];
export const customAt = (p: { lat: number; lng: number } | null | undefined) => p ? customs.find(a => inBox(a.box, p)) ?? null : null;
export const customsReady: Promise<void> = (async () => {
  try { const r = await (await caches.open(OFM_CACHE)).match(OFM_LIST); if (r) { customs = await r.json(); changed(); } } catch { /* no Cache Storage */ }
})();
const saveList = async () => { await (await caches.open(OFM_CACHE)).put(OFM_LIST, new Response(JSON.stringify(customs), { headers: { 'content-type': 'application/json' } })); changed(); };
let tileTemplate: string | null = null;
async function template(): Promise<string> {
  if (tileTemplate) return tileTemplate;
  const r = await fetch('https://tiles.openfreemap.org/planet', { signal: AbortSignal.timeout(10_000) });
  const t = (await r.json()).tiles?.[0];
  if (typeof t !== 'string') throw new Error('no tile url');
  return (tileTemplate = t);
}
/**
 * Download one plan area (user-started): <= 3,000 tiles, <= 50 MB, 4 requests at a time. Empty sea/ice tiles are fine;
 * more than 2% failed tiles = the download failed (nothing half-saved is used). Browsers send their own user agent; the
 * site's origin identifies the app.
 */
export async function downloadCustom(a: { id: string; box: Box; maxZ: number }, onProgress?: (pct: number) => void): Promise<boolean> {
  try {
    void import('../ui/RealMap');
    const tpl = await template(), tiles = tilesFor(a.box, a.maxZ);
    if (tiles.length > OFM.maxTiles) return false;
    const c = await caches.open(OFM_CACHE);
    let i = 0, done = 0, bytes = 0, failed = 0, stop = false;
    const worker = async () => {
      while (!stop && i < tiles.length) {
        const [z, x, y] = tiles[i++];
        try {
          const r = await fetch(tpl.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)), { signal: AbortSignal.timeout(20_000) });
          if (r.ok) { const buf = await r.arrayBuffer(); bytes += buf.byteLength; if (bytes > OFM.maxBytes) { stop = true; break; } await c.put(`/ofm/${a.id}/${z}/${x}/${y}`, new Response(buf)); }
          else if (r.status !== 204 && r.status !== 404) failed++;
        } catch { failed++; }
        onProgress?.(Math.round(100 * ++done / tiles.length));
      }
    };
    await Promise.all(Array.from({ length: OFM.parallel }, worker));
    if (stop || failed > tiles.length * 0.02) { await deleteCustom(a.id); return false; }
    customs = [...customs.filter(x => x.id !== a.id), { id: a.id, box: a.box, maxZ: a.maxZ, tiles: tiles.length, bytes, savedAt: Date.now() }];
    await saveList();
    return true;
  } catch { return false; }
}
export async function deleteCustom(id: string) {
  try { const c = await caches.open(OFM_CACHE); for (const k of await c.keys()) if (new URL(k.url).pathname.startsWith(`/ofm/${id}/`)) await c.delete(k); } catch { /* gone */ }
  customs = customs.filter(a => a.id !== id); await saveList().catch(() => changed());
}
/** One saved tile for the offline map (MapLibre protocol "tabofm://id/z/x/y"); empty when the area has no data there. */
export async function savedTile(path: string): Promise<ArrayBuffer> {
  try { const r = await (await caches.open(OFM_CACHE)).match(`/ofm/${path}`); return r ? await r.arrayBuffer() : new ArrayBuffer(0); } catch { return new ArrayBuffer(0); }
}

// ---------- downloads in progress: kept here, not in a screen, so leaving the screen neither stops nor hides them ----------
const progress = new Map<string, number>();
export const downloading = (id: string) => progress.get(id) ?? null;
/** Start a download once (a second tap while it runs does nothing). id: a bundled file name or a custom area id. */
export function startDownload(id: string, run: (onPct: (p: number) => void) => Promise<boolean>): Promise<boolean> {
  if (progress.has(id)) return Promise.resolve(false);
  progress.set(id, 0); changed();
  let last = -1;
  return run(p => { if (p !== last) { last = p; progress.set(id, p); changed(); } }).finally(() => { progress.delete(id); changed(); });
}
/** A plan area counts as saved when a saved area (same or bigger) covers it. */
export const covered = (b: Box) => customs.some(a => a.box[0] <= b[0] + 1e-3 && a.box[1] <= b[1] + 1e-3 && a.box[2] >= b[2] - 1e-3 && a.box[3] >= b[3] - 1e-3);
