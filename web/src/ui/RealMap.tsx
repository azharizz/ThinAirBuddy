// The real map (MapLibre + OpenStreetMap data). Loaded only when needed (big library). Same layers as the drawn map:
// your track, the planned places, the way down (red), data-worked spots, aid posts, you. Labels are HTML pills (no
// map fonts to download, so the offline copy is just the area file). Pick mode: tap to set a place's position.
import { layers, namedFlavor } from '@protomaps/basemaps';
import * as maplibregl from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { FileSource, PMTiles, Protocol } from 'pmtiles';
import { useEffect, useRef, useState } from 'react';
import type { Place } from '../domain/engine';
import { signalSpots, type TrackPt } from '../domain/track';
import { savedFile, savedTile, type MapSource } from '../features/maps';
import ofmStyle from '../../../shared/ui/ofm-style.json';

// MapLibre looks for its worker next to its own file, which bundling breaks: Vite bundles the worker and gives its URL.
maplibregl.setWorkerUrl(workerUrl);
const protocol = new Protocol();
maplibregl.addProtocol('pmtiles', protocol.tile);
// A saved area of your own plan: tiles read from Cache Storage ("tabofm://<area id>/<z>/<x>/<y>").
maplibregl.addProtocol('tabofm', async (params: { url: string }) => ({ data: await savedTile(params.url.replace('tabofm://', '')) }));
const ATTR_OFM = '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';
const ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> · <a href="https://protomaps.com" target="_blank">Protomaps</a>';

type LL = { lat: number; lng: number };
export type RealMapProps = {
  source: Exclude<MapSource, null>; trail: TrackPt[]; help?: Place[]; plan?: (LL & { name: string })[];
  down?: { target: (LL & { name: string | null }) | null }; label?: (p: LL) => string | null; lastOnly?: boolean;
  pick?: { at: LL | null; center: LL; onPick: (p: LL) => void }; height?: number;
};

async function styleFor(src: RealMapProps['source']): Promise<StyleSpecification> {
  if (src.kind === 'osm') return { version: 8, sources: { base: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>' } },
    layers: [{ id: 'base', type: 'raster', source: 'base' }] };
  if (src.kind === 'ofm' || src.kind === 'ofm-offline') {
    // OpenFreeMap (OpenMapTiles schema), no text layers: our own pills name the places, so an offline area is tiles only.
    const base = src.kind === 'ofm' ? { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: ATTR_OFM }
      : { type: 'vector', tiles: [`tabofm://${src.custom.id}/{z}/{x}/{y}`], minzoom: 5, maxzoom: src.custom.maxZ, bounds: src.custom.box, attribution: ATTR_OFM };
    return { version: 8, sources: { openmaptiles: base }, layers: ofmStyle.layers } as unknown as StyleSpecification;
  }
  let url = `pmtiles://${location.origin}/maps/${src.area.file}`;
  if (src.kind === 'offline') {
    const f = await savedFile(src.area);
    if (f) { protocol.add(new PMTiles(new FileSource(f))); url = `pmtiles://${f.name}`; }
  }
  // No text layers: labels would need map fonts; our own pills name the places that matter.
  return { version: 8, sources: { base: { type: 'vector', url, attribution: ATTR } },
    layers: layers('base', namedFlavor('light'), { lang: 'en' }).filter(l => l.type !== 'symbol') };
}

const el = (cls: string, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export default function RealMap(p: RealMapProps) {
  const box = useRef<HTMLDivElement>(null), map = useRef<maplibregl.Map | null>(null), marks = useRef<maplibregl.Marker[]>([]);
  const [ready, setReady] = useState(false), [failed, setFailed] = useState(false);
  const key = p.source.kind + ('area' in p.source ? p.source.area.file : 'custom' in p.source ? p.source.custom.id : '');

  useEffect(() => {
    let gone = false;
    void styleFor(p.source).then(style => {
      if (gone || !box.current) return;
      try {
        const m = new maplibregl.Map({ container: box.current, style, attributionControl: { compact: true }, center: [(p.pick?.center ?? p.trail[p.trail.length - 1] ?? { lng: 0 }).lng, (p.pick?.center ?? p.trail[p.trail.length - 1] ?? { lat: 0 }).lat], zoom: 12, maxZoom: 16, dragRotate: false, pitchWithRotate: false });
        m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
        m.on('load', () => { if (!gone) setReady(true); });
        m.on('error', (e: { error?: unknown }) => { if ((e.error as { status?: number })?.status === 404) setFailed(true); });
        map.current = m;
      } catch { setFailed(true); } // no WebGL: the caller shows the drawn map
    });
    return () => { gone = true; marks.current.forEach(x => x.remove()); marks.current = []; map.current?.remove(); map.current = null; setReady(false); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // overlays: redrawn when the data changes
  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    const cur = p.trail[p.trail.length - 1];
    const pts = p.trail.filter((_, i) => i % Math.max(1, Math.floor(p.trail.length / 600)) === 0 || i === p.trail.length - 1);
    const line = (a: LL[]) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: a.map(q => [q.lng, q.lat]) } });
    let downPath: TrackPt[] = [];
    if (p.down?.target && cur) { const j = [...p.trail].reverse().findIndex(q => Math.abs(q.lat - p.down!.target!.lat) < 1e-4 && Math.abs(q.lng - p.down!.target!.lng) < 1e-4); if (j >= 0) downPath = p.trail.slice(p.trail.length - 1 - j); }
    const near = (q: LL) => !cur || (Math.abs(q.lat - cur.lat) < 0.15 && Math.abs(q.lng - cur.lng) < 0.15);
    const planN = (p.plan ?? []).filter(near).slice(0, 3);
    const data: Record<string, ReturnType<typeof line>> = {
      track: line(p.lastOnly ? [] : pts), plan: line(!p.lastOnly && cur && planN.length && !p.down ? [cur, ...planN.slice(0, 2)] : []), down: line(downPath.length > 1 ? downPath : []),
    };
    for (const [id, f] of Object.entries(data)) {
      const s = m.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (s) s.setData(f); else m.addSource(id, { type: 'geojson', data: f });
    }
    if (!m.getLayer('track')) {
      m.addLayer({ id: 'plan', type: 'line', source: 'plan', paint: { 'line-color': '#8a97ab', 'line-width': 2.6, 'line-dasharray': [2, 2] } });
      m.addLayer({ id: 'track-halo', type: 'line', source: 'track', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 7 } });
      m.addLayer({ id: 'track', type: 'line', source: 'track', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#27375a', 'line-width': 3.6 } });
      m.addLayer({ id: 'down', type: 'line', source: 'down', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#d23c2f', 'line-width': 5, 'line-dasharray': [0.2, 1.6] } });
    }
    marks.current.forEach(x => x.remove()); marks.current = [];
    const add = (q: LL, node: HTMLElement, anchor: maplibregl.PositionAnchor = 'center') => marks.current.push(new maplibregl.Marker({ element: node, anchor }).setLngLat([q.lng, q.lat]).addTo(m));
    // labels: collected, then placed by priority (you > target > aid > signal > plan); a label that would cover another is dropped
    const pills: { q: LL; t: string; kind: string; pri: number }[] = [];
    const pill = (q: LL, t: string | null, kind: string, pri: number) => { if (t) pills.push({ q, t, kind, pri }); };
    const help = (p.help ?? []).filter(near);
    if (!p.lastOnly && cur) signalSpots(p.trail).filter(near).forEach(q => { add(q, el('mdot sg')); pill(q, `${p.label?.(q) ?? 'data'} · signal`, 'sig', 3); });
    help.forEach(q => { add(q, el('mdot ad', '+')); pill(q, q.type === 'clinic' ? q.name.replace(/ HRA aid post/, ' aid post') : q.name, 'aid', 2); });
    if (!p.lastOnly) planN.slice(0, 2).forEach(q => pill(q, q.name, '', 4));
    if (p.down?.target) pill(p.down.target, `${p.down.target.name ?? 'Target'} · target altitude`, 'sig', 1);
    if (cur && !p.pick) { add(cur, el(`mdot me ${p.down ? 'dn' : ''}`)); pill(cur, `${p.label?.(cur) ?? 'Here'}${cur.alt ? ` · ${Math.round(cur.alt).toLocaleString('en')} m` : ''}`, p.down ? 'down' : 'cur', 0); }
    // frame: everything near you (or the pick point)
    const all: LL[] = p.pick ? [p.pick.at ?? p.pick.center] : [...(p.lastOnly || !cur ? (cur ? [cur] : []) : pts.filter(near)), ...help, ...planN, ...(p.down?.target ? [p.down.target] : [])];
    if (all.length) {
      const b = new maplibregl.LngLatBounds([all[0].lng, all[0].lat], [all[0].lng, all[0].lat]); all.forEach(q => b.extend([q.lng, q.lat]));
      m.fitBounds(b, { padding: 46, maxZoom: p.pick ? 12 : 14, duration: 0 });
    }
    const placed: { x: number; y: number; w: number }[] = [];
    for (const l of pills.sort((a, b) => a.pri - b.pri)) {
      const pt = m.project([l.q.lng, l.q.lat]), w = l.t.length * 6.4 + 18, x = pt.x + 8, y = pt.y - 22;
      if (placed.some(o => x < o.x + o.w && o.x < x + w && Math.abs(o.y - y) < 20)) continue;
      placed.push({ x, y, w }); add(l.q, el(`mlab ${l.kind}`, esc(l.t)), 'bottom-left');
    }
  }, [ready, p.trail, p.help, p.plan, p.down, p.lastOnly, p.pick?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  // pick mode: tap sets the point
  useEffect(() => {
    const m = map.current; if (!m || !ready || !p.pick) return;
    let mk: maplibregl.Marker | null = p.pick.at ? new maplibregl.Marker({ color: '#2f6fd6' }).setLngLat([p.pick.at.lng, p.pick.at.lat]).addTo(m) : null;
    const on = (e: maplibregl.MapMouseEvent) => { const q = { lat: +e.lngLat.lat.toFixed(5), lng: +e.lngLat.lng.toFixed(5) }; mk?.remove(); mk = new maplibregl.Marker({ color: '#2f6fd6' }).setLngLat([q.lng, q.lat]).addTo(m); p.pick!.onPick(q); };
    m.on('click', on);
    return () => { m.off('click', on); mk?.remove(); };
  }, [ready, !!p.pick]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) throw new Error('map failed');
  return <div ref={box} className="rmap" style={{ height: p.height ?? 230 }} />;
}
