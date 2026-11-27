// Offline map (F7, PRODUCT.md §6.10): OpenStreetMap vector tiles from ONE PMTiles file kept in Cache Storage,
// plus the pack's places, your GPS trail and (red Result) the way down = your own trail in reverse.
// No glyphs/fonts needed: labels are HTML markers, so nothing is fetched from the network.
import * as maplibregl from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { FileSource, PMTiles, Protocol } from 'pmtiles';
// The map worker, bundled by Vite into one file (served offline by the service worker like the rest of the app).
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef } from 'react';
import type { Place, Pt } from '../domain/engine';
import type { Pack } from '../features/pack';

export const MAP_CACHE = 'atg-map', MAP_URL = '/maps/trek.pmtiles';
maplibregl.setWorkerUrl(workerUrl);
const protocol = new Protocol();
maplibregl.addProtocol('pmtiles', protocol.tile);
let basemap: Promise<string | null> | null = null;

/** Setup: download the trek's map file once (Wi-Fi). Returns its size in MB, or null if this build has no map file. */
export async function downloadMap(): Promise<number | null> {
  try {
    const r = await fetch(MAP_URL, { cache: 'no-store' });
    if (!r.ok || !(r.headers.get('content-type') ?? '').match(/octet|pmtiles|binary/)) return null;
    const blob = await r.clone().blob();
    await (await caches.open(MAP_CACHE)).put(MAP_URL, new Response(blob));
    basemap = null;
    return +(blob.size / 1e6).toFixed(1);
  } catch { return null; }
}
/** The basemap works fully offline: the PMTiles file is read from Cache Storage as a local File. */
function loadBasemap(): Promise<string | null> {
  return (basemap ??= (async () => {
    try {
      const res = await (await caches.open(MAP_CACHE)).match(MAP_URL);
      if (!res) return null;
      const file = new File([await res.blob()], 'trek.pmtiles');
      protocol.add(new PMTiles(new FileSource(file)));
      return 'pmtiles://trek.pmtiles';
    } catch { return null; }
  })());
}

function style(tiles: string | null): StyleSpecification {
  const s: StyleSpecification = { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#E8E3D8' } }] };
  if (tiles) {
    s.sources.base = { type: 'vector', url: tiles, attribution: '© OpenStreetMap contributors, Protomaps' };
    s.layers.push(
      { id: 'earth', type: 'fill', source: 'base', 'source-layer': 'earth', paint: { 'fill-color': '#EDE8DC' } },
      { id: 'landcover', type: 'fill', source: 'base', 'source-layer': 'landcover', paint: { 'fill-color': ['match', ['get', 'kind'], 'glacier', '#FFFFFF', 'barren', '#E2DCCF', 'forest', '#CFE0C3', '#E5E2D3'], 'fill-opacity': 0.8 } },
      { id: 'water', type: 'fill', source: 'base', 'source-layer': 'water', paint: { 'fill-color': '#A9CBE8' } },
      { id: 'roads', type: 'line', source: 'base', 'source-layer': 'roads', paint: { 'line-color': '#8A7F6B', 'line-width': 1.4, 'line-dasharray': [2, 1] } },
    );
  }
  return s;
}

type Props = { pack: Pack; trail: Pt[]; pos: { lat: number; lng: number } | null; signalSpots: { lat: number; lng: number }[]; full?: boolean;
  down?: { target: { lat: number; lng: number; name: string } | null; highlight: (Place & { distM: number })[] } };

const line = (coords: number[][]) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: coords } });

export function MapView({ pack, trail, pos, signalSpots, full, down }: Props) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let map: maplibregl.Map | null = null, dead = false;
    loadBasemap().then(tiles => {
      if (dead || !el.current) return;
      map = new maplibregl.Map({ container: el.current, style: style(tiles), bounds: pack.bbox as [number, number, number, number], fitBoundsOptions: { padding: 24 }, attributionControl: { compact: true } });
      map.on('load', () => {
        if (!map) return;
        const route = pack.days.filter(d => d.lat != null).map(d => [d.lng!, d.lat!]);
        map.addSource('route', { type: 'geojson', data: line(route) });
        map.addLayer({ id: 'route', type: 'line', source: 'route', paint: { 'line-color': '#13212E', 'line-width': 2, 'line-dasharray': [1, 2], 'line-opacity': 0.6 } });
        map.addSource('trail', { type: 'geojson', data: line(trail.map(p => [p.lng, p.lat])) });
        map.addLayer({ id: 'trail', type: 'line', source: 'trail', paint: { 'line-color': '#2563C9', 'line-width': 4 } });
        if (down?.target) {
          // The way down: your own recorded trail in reverse; if there is no trail yet, the direction to the target.
          const from = pos ?? (trail.length ? trail[trail.length - 1] : null);
          const back = trail.length >= 2 ? [...trail].reverse().map(p => [p.lng, p.lat]) : from ? [[from.lng, from.lat], [down.target.lng, down.target.lat]] : [];
          map.addSource('down', { type: 'geojson', data: line(back) });
          map.addLayer({ id: 'down', type: 'line', source: 'down', paint: { 'line-color': '#C62233', 'line-width': 6, 'line-opacity': 0.85 } });
        }
        const mk = (lat: number, lng: number, text: string, cls: string) => {
          const d = document.createElement('div'); d.className = `mk ${cls}`; d.textContent = text;
          new maplibregl.Marker({ element: d }).setLngLat([lng, lat]).addTo(map!);
        };
        const icon = { helipad: '🚁', clinic: '✚', signal: '📶', village: '⌂', lodge: '⌂' } as const;
        for (const p of pack.places) mk(p.lat, p.lng, `${icon[p.type]} ${p.name}${p.altM ? ` ${p.altM} m` : ''}`, p.type);
        for (const s of signalSpots) mk(s.lat, s.lng, '📶 worked here', 'signal');
        if (down?.target) mk(down.target.lat, down.target.lng, `⬇ ${down.target.name}`, 'target');
        if (pos) { const d = document.createElement('div'); d.className = 'me'; d.title = 'You'; new maplibregl.Marker({ element: d }).setLngLat([pos.lng, pos.lat]).addTo(map); }
        const focus = [pos, down?.target].filter(Boolean) as { lat: number; lng: number }[];
        if (focus.length === 2) map.fitBounds([[Math.min(focus[0].lng, focus[1].lng), Math.min(focus[0].lat, focus[1].lat)], [Math.max(focus[0].lng, focus[1].lng), Math.max(focus[0].lat, focus[1].lat)]], { padding: 60, maxZoom: 14 });
        else if (pos && !full) map.jumpTo({ center: [pos.lng, pos.lat], zoom: 12 });
      });
    });
    return () => { dead = true; map?.remove(); };
  }, [pack, trail.length, pos?.lat, pos?.lng, full, down?.target?.name, signalSpots.length]);
  return <div ref={el} className={`map${full ? ' full' : ''}`} role="img" aria-label="Offline trek map" />;
}
