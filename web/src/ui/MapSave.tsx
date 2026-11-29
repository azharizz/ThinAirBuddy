// The offline map for this plan, wherever it is: a bundled route area (one file) or the plan's own area from
// OpenFreeMap (one or more user-started downloads within its per-download limits). Used by Get started and Plan.
import { useEffect, useState } from 'react';
import { lookupPlace } from '../domain/plan';
import { areaFor, covered, customAreas, deleteArea, deleteCustom, downloadArea, downloadCustom, downloading, isSaved, onMapsChange, planAreas, startDownload } from '../features/maps';
import { toast, useApp } from './kit';

const mb = (b: number) => `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`;
export type MapPart = { id: string; label: string; size: string; saved: boolean; pct: number | null; save: () => void; remove: () => void };

export function usePlanMap(): { parts: MapPart[]; none: boolean; allSaved: boolean; source: 'bundled' | 'ofm' | null } {
  const [app, s] = useApp(), [, tick] = useState(0);
  useEffect(() => onMapsChange(() => tick(x => x + 1)), []);
  const p = s.plan, st = p ? lookupPlace(p.start.place) : null;
  const pts = p ? [...(st?.lat != null && st.lng != null ? [{ lat: st.lat, lng: st.lng }] : []), ...p.days.filter(d => d.lat != null && d.lng != null).map(d => ({ lat: d.lat!, lng: d.lng! }))] : [];
  if (!pts.length) return { parts: [], none: true, allSaved: false, source: null };
  const done = (ok: boolean) => toast(ok ? 'Map saved: it works with no signal now.' : app.isOnline() ? 'Download failed. Try again on Wi-Fi.' : 'Downloading a map needs signal.');
  const b = areaFor(pts);
  if (b) {
    const saved = isSaved(b);
    return { source: 'bundled', none: false, allSaved: saved, parts: [{ id: b.file, label: 'This route area', size: mb(b.bytes), saved, pct: downloading(b.file),
      save: () => void startDownload(b.file, on => downloadArea(b, on)).then(done), remove: () => void deleteArea(b) }] };
  }
  const areas = planAreas(pts);
  const parts = areas.map((a, k) => {
    const saved = covered(a.box), own = customAreas().find(c => c.id === a.id);
    return { id: a.id, label: areas.length > 1 ? `Part ${k + 1} of ${areas.length}` : "This plan's area", size: own ? mb(own.bytes) : `about ${mb(a.estBytes)}`, saved, pct: downloading(a.id),
      save: () => void startDownload(a.id, on => downloadCustom(a, on)).then(done), remove: () => void Promise.all(customAreas().filter(c => c.box[0] <= a.box[2] && c.box[2] >= a.box[0] && c.box[1] <= a.box[3] && c.box[3] >= a.box[1]).map(c => deleteCustom(c.id))) };
  });
  return { source: 'ofm', none: false, allSaved: parts.every(x => x.saved), parts };
}
