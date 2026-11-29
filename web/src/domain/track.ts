// GPS track -> "track facts" (F7, PRODUCT.md §6.12). Code turns the raw trail into a small, checkable summary;
// only this summary (~150 tokens) ever reaches a model. The raw trail never leaves the phone.
import routesData from '../../../shared/routes/routes.json';
import { haversineM, type Pt } from './engine';

/** A breadcrumb: GPS + the measured signal (0-3 bars, null = unknown) + whether data actually worked here. */
export type TrackPt = Pt & { sig?: number | null; data?: boolean };
export type Night = { date: string; sleepAltM: number };
export type Named = { name: string; lat: number; lng: number; altM: number | null };

const MAX_SEGMENT_MS = 2 * 3_600_000, MIN_MOVE_M = 50;
const day = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export const GAZETTEER: Named[] = Object.entries(routesData.gazetteer as Record<string, (number | null)[]>)
  .filter(([, v]) => v[1] != null).map(([k, [altM, lat, lng]]) => ({ name: k.replace(/\b\w/g, c => c.toUpperCase()), lat: lat!, lng: lng!, altM }));

/** Nearest known place within maxM (offline gazetteer + any extra places). */
export function placeName(p: { lat: number; lng: number }, extra: Named[] = [], maxM = 2500): string | null {
  let best: Named | null = null, bd = Infinity;
  for (const q of [...extra, ...GAZETTEER]) { const d = haversineM(p, q); if (d < bd) { bd = d; best = q; } }
  return best && bd <= maxM ? best.name : null;
}

/** Sleeping altitude per night = median altitude of the points between 22:00 and 05:00 (barometer-smoothed GPS is noisy). */
export function nights(trail: TrackPt[]): Night[] {
  const by = new Map<string, number[]>();
  for (const p of trail) {
    if (p.alt == null) continue;
    const h = new Date(p.t).getHours();
    if (h >= 22 || h < 5) { const key = day(h < 5 ? p.t - 6 * 3_600_000 : p.t); by.set(key, [...(by.get(key) ?? []), p.alt]); }
  }
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([date, alts]) => ({ date, sleepAltM: Math.round(median(alts)) }));
}

/** Altitude now: median of the last 3 fixes (one bad fix must not move the number). */
export function currentAlt(trail: TrackPt[]): number | null {
  const a = trail.filter(p => p.alt != null).slice(-3).map(p => p.alt!);
  return a.length ? Math.round(median(a)) : null;
}

/** Minutes actually walking between two trail indexes: segments that moved >= 50 m in < 2 h (stops and nights don't count). */
export function movingMin(trail: TrackPt[], from: number, to: number): number {
  let ms = 0;
  for (let i = Math.max(1, from + 1); i <= to; i++) {
    const dt = trail[i].t - trail[i - 1].t;
    if (dt <= MAX_SEGMENT_MS && haversineM(trail[i - 1], trail[i]) >= MIN_MOVE_M) ms += dt;
  }
  return Math.round(ms / 60_000);
}

/** Evening-check trigger: today you walked > 1 km and have now stayed within 250 m for >= 15 min at a known stop
 *  (a village of the plan, within 1 km), or >= 60 min anywhere else: a tea break on the trail is not an arrival. */
export function arrivedAt(trail: TrackPt[], now: number, stops: Named[] = []): number | null {
  const today = trail.filter(p => day(p.t) === day(now) && new Date(p.t).getHours() >= 5);
  if (today.length < 3) return null;
  let k = today.length - 1;
  while (k > 0 && haversineM(today[k - 1], today[today.length - 1]) <= 250) k--;
  const walked = today.slice(0, k + 1).reduce((m, p) => Math.max(m, haversineM(p, today[k])), 0);
  const atStop = stops.some(s => haversineM(s, today[k]) <= 1000);
  return walked > 1000 && now - today[k].t >= (atStop ? 15 : 60) * 60_000 ? today[k].t : null;
}

export type TrackFacts = {
  nights: Night[]; lastNight: Night | null; curAltM: number | null; gainTodayM: number | null; gain2DaysM: number | null;
  hoursAtCurrentAlt: number | null; restNights: number; arrivedAt: number | null;
  signal: { name: string | null; at: number; downMin: number; lat: number; lng: number } | null;
};

export function trackFacts(trail: TrackPt[], now: number, extra: Named[] = []): TrackFacts {
  const ns = nights(trail).filter(n => n.date < day(now) || new Date(now).getHours() >= 22);
  const past = ns.filter(n => n.date < day(now)), lastNight = past[past.length - 1] ?? null;
  const cur = currentAlt(trail);
  const prev2 = past[past.length - 2] ?? null;
  let restNights = 0;
  for (let i = 1; i < ns.length; i++) if (Math.abs(ns[i].sleepAltM - ns[i - 1].sleepAltM) < 50) restNights++;
  // the time at roughly this altitude (within 150 m), walking back
  let h: number | null = null;
  if (cur != null && trail.length) { let i = trail.length - 1; while (i > 0 && trail[i - 1].alt != null && Math.abs(trail[i - 1].alt! - cur) <= 150) i--; h = Math.round((now - trail[i].t) / 360_000) / 10; }
  return {
    nights: ns, lastNight, curAltM: cur, gainTodayM: cur != null && lastNight ? cur - lastNight.sleepAltM : null,
    gain2DaysM: cur != null && prev2 ? cur - prev2.sleepAltM : null, hoursAtCurrentAlt: h, restNights,
    arrivedAt: arrivedAt(trail, now, extra), signal: nearestSignal(trail, extra),
  };
}

/** The way down = your own trail reversed: the latest point at or below the target altitude, and the time from there. */
export function descentInfo(trail: TrackPt[], targetAltM: number, extra: Named[] = []): { distKm: number; upMin: number; estDownMin: number; name: string | null; lat: number; lng: number } | null {
  for (let j = trail.length - 1; j >= 0; j--) {
    const p = trail[j];
    if (p.alt != null && p.alt <= targetAltM + 30) {
      let m = 0;
      for (let i = j + 1; i < trail.length; i++) m += haversineM(trail[i - 1], trail[i]);
      const upMin = movingMin(trail, j, trail.length - 1);
      return { distKm: Math.round(m / 100) / 10, upMin, estDownMin: Math.round(upMin * 0.6), name: placeName(p, extra), lat: p.lat, lng: p.lng };
    }
  }
  return null;
}

/** Nearest place on your own trail where data actually worked (this trip's measurement), walking back. */
export function nearestSignal(trail: TrackPt[], extra: Named[] = []) {
  const end = trail[trail.length - 1];
  if (!end) return null;
  for (let j = trail.length - 1; j >= 0; j--) {
    const p = trail[j];
    if (p.data && haversineM(p, end) > 300) {
      return { name: placeName(p, extra), at: p.t, downMin: Math.round(movingMin(trail, j, trail.length - 1) * 0.6), lat: p.lat, lng: p.lng };
    }
  }
  return null;
}

/** Places where data worked on this trip (deduplicated within 300 m), for the map. */
export function signalSpots(trail: TrackPt[]): TrackPt[] {
  const out: TrackPt[] = [];
  for (const p of trail) if (p.data && !out.some(q => haversineM(p, q) < 300)) out.push(p);
  return out;
}

/** The ~150-token text the models see. Never raw points. */
/** Signed metres as words: a small model misreads "gain -261 m" as a climb. */
const updown = (m: number) => m > 0 ? `went up ${m} m` : m < 0 ? `went down ${-m} m` : 'same altitude';
export function factsText(f: TrackFacts): string {
  const n = f.nights.slice(-3).map(x => `${x.date.slice(5)} ${x.sleepAltM} m`).join(', ');
  return [n && `slept at: ${n}`, f.curAltM != null && `now ${f.curAltM} m`, f.gainTodayM != null && `${updown(f.gainTodayM)} since last night`,
    f.gain2DaysM != null && `${updown(f.gain2DaysM)} in 2 days`, f.hoursAtCurrentAlt != null && `${f.hoursAtCurrentAlt} h at this altitude`,
    `rest nights ${f.restNights}`].filter(Boolean).join('; ');
}
