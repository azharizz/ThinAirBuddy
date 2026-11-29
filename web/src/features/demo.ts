// Demo trip (synthetic people only, PRODUCT.md §1.3 rule 7): Dawa's EBC group, 3 days of replayed GPS track
// ending in Dingboche today, morning checks done. Lets judges run the whole loop on a laptop with no GPS.
// Everything after loading is the real app: real rules, real router, real outbox.
import { routePlan } from '../domain/plan';
import type { TrackPt } from '../domain/track';
import type { App, CheckRec, Person } from './app';

type Wp = [name: string, lat: number, lng: number, alt: number, data?: boolean];
const YESTERDAY: Wp[] = [['Namche', 27.8048, 86.714, 3440, true], ['Kyangjuma', 27.8195, 86.7349, 3550], ['Phunki Tenga', 27.8312, 86.7489, 3250], ['Tengboche', 27.8362, 86.7642, 3867]];
const TODAY: Wp[] = [['Tengboche', 27.8362, 86.7642, 3867], ['Deboche', 27.8326, 86.7765, 3820], ['Pangboche', 27.8573, 86.7946, 3985, true], ['Somare', 27.8700, 86.8100, 4010], ['Orsho', 27.8800, 86.8200, 4190], ['Dingboche', 27.892, 86.831, 4410]];
const MIN = 60_000;

/** Breadcrumbs every ~10 min between waypoints (walking), with the signal measured at each. */
function walk(wps: Wp[], start: number, end: number): TrackPt[] {
  const out: TrackPt[] = [], seg = (end - start) / (wps.length - 1);
  for (let i = 0; i < wps.length - 1; i++) {
    const [, la, lo, al, data] = wps[i], [, lb, mb, bl] = wps[i + 1], n = Math.max(1, Math.round(seg / (10 * MIN)));
    for (let k = 0; k < n; k++) {
      const f = k / n, t = Math.round(start + i * seg + f * seg);
      out.push({ t, lat: la + (lb - la) * f, lng: lo + (mb - lo) * f, alt: Math.round(al + (bl - al) * f), sig: k === 0 && data ? 3 : k === 0 && i === 0 ? 1 : 0, data: k === 0 && !!data });
    }
  }
  const [, lat, lng, alt] = wps[wps.length - 1];
  out.push({ t: end, lat, lng, alt, sig: 1, data: false });
  return out;
}
/** Standing still: a point every 30 min (nights, after arrival). */
function stay(wp: Wp, from: number, to: number): TrackPt[] {
  const out: TrackPt[] = [];
  for (let t = from; t <= to; t += 30 * MIN) out.push({ t, lat: wp[1], lng: wp[2], alt: wp[3], sig: 0, data: false });
  return out;
}
const at = (base: Date, dayOff: number, h: number, m = 0) => { const d = new Date(base); d.setDate(d.getDate() + dayOff); d.setHours(h, m, 0, 0); return d.getTime(); };

export function loadDemo(app: App) {
  const now = app.now(), base = new Date(now);
  // Today's walk ends 50 min ago (so the evening check is due now), and takes 4 h 10 min.
  let arrive = now - 50 * MIN, leave = arrive - 250 * MIN;
  const earliest = at(base, 0, 5, 30);
  if (leave < earliest) { leave = earliest; arrive = Math.max(leave + 60 * MIN, Math.min(arrive, now - 20 * MIN)); }
  const trail: TrackPt[] = [
    ...stay(YESTERDAY[0], at(base, -2, 20), at(base, -1, 7, 30)),
    ...walk(YESTERDAY, at(base, -1, 8), at(base, -1, 12, 30)),
    ...stay(YESTERDAY[3], at(base, -1, 13), Math.min(leave - 30 * MIN, at(base, 0, 7, 30))),
    ...walk(TODAY, leave, arrive),
    ...stay(TODAY[5], arrive + 10 * MIN, now - 5 * MIN),
  ].sort((a, b) => a.t - b.t);
  const startDate = new Date(at(base, -4, 12)).toISOString().slice(0, 10);
  const people: Person[] = [
    { id: 'demo-sofia', code: 'P1', name: 'Sofia', age: 58, lang: 'es', meds: 'blood-pressure tablet (amlodipine), daily', notes: 'first time at altitude', device: 'none', paired: false, nextCheckAt: null },
    { id: 'demo-tom', code: 'P2', name: 'Tom', age: 26, lang: 'en', meds: '', notes: 'wants to skip the rest day', device: 'companion', paired: false, nextCheckAt: null },
    { id: 'demo-dawa', code: 'P3', name: 'Dawa', age: 31, lang: 'en', meds: '', notes: 'guide, holds the group phone', device: 'this', paired: true, nextCheckAt: null },
  ];
  const morning = Math.min(at(base, 0, 7, 10), leave - 20 * MIN), evening = at(base, -1, 18, 30);
  const chk = (id: string, pid: string, t: number, alt: number, s: [number, number, number, number]): CheckRec => ({
    id, personId: pid, at: t, altM: alt, lat: 27.8362, lng: 86.7642, words: '', tests: null, by: 'group', descentAltM: null,
    verdict: 'ok', ruleIds: ['R-OK'], total: s.reduce((a, b) => a + b, 0), ams: false, band: 'none', flags: [],
    scores: { headache: s[0], gi: s[1], fatigue: s[2], dizziness: s[3] }, explain: { title: 'OK to continue', body: '', source: 'template' }, calls: 0, inferredBy: 'form',
  });
  const checks = [
    chk('d1', 'demo-sofia', evening, 3867, [0, 0, 1, 0]), chk('d2', 'demo-tom', evening + 3 * MIN, 3867, [0, 0, 0, 0]), chk('d3', 'demo-dawa', evening + 5 * MIN, 3867, [0, 0, 0, 0]),
    chk('d4', 'demo-sofia', morning, 3867, [0, 0, 1, 0]), chk('d5', 'demo-tom', morning + 3 * MIN, 3867, [0, 0, 0, 0]), chk('d6', 'demo-dawa', morning + 5 * MIN, 3867, [0, 0, 0, 0]),
  ];
  const pangboche = trail.find(p => p.data && p.t > leave);
  const plan = { ...routePlan('EBC classic', now, startDate), editedAt: now };
  app.replace(s => ({
    ...s, plan, people, checks, trail, jobs: [], answers: [], events: [], descent: null, suggestion: null, recheckedAt: 0, report: null, reviews: {}, summaries: {},
    oxygen: { cylinders: [{ litres: 4, startBar: 300 }, { litres: 4, startBar: 300 }], inUse: null, since: null, flowLpm: null, reads: [] },
    pos: { lat: 27.892, lng: 86.831, alt: 4410, acc: 8, at: now - 5 * MIN }, lastSync: pangboche?.t ?? null, lastSyncPlace: pangboche ? 'Pangboche' : null,
    groupCode: 'TAB-EBC7', weather: s.weather, shareNames: true,
  }));
  // The earlier checks and the trip header go up with the next signal, like on a real trip.
  app.syncTrip();
  for (const c of checks) app.queueCheck(c, people.find(p => p.id === c.personId)!);
  return { arrive };
}

/** Demo only: walk back down the recorded trail (the way down = the way up, reversed), one breadcrumb per tick.
 *  Reaching a place where data worked on the way up turns the simulated "no signal" off, as in the field. */
export function simulateDescent(app: App, onDone?: () => void, step?: () => void): () => void {
  const s = app.get(), d = s.descent; if (!d) return () => {};
  const back = [...s.trail].reverse().filter((p, i, a) => i === 0 || Math.abs((p.alt ?? 0) - (a[i - 1].alt ?? 0)) > 8 || p.data);
  let i = 1;
  const timer = setInterval(() => {
    const p = back[i++];
    if (!p) { clearInterval(timer); onDone?.(); return; }
    step?.(); // the simulator moves its clock: going down is faster than up
    app.recordPosition({ lat: p.lat, lng: p.lng, alt: p.alt ?? null, acc: 8, at: app.now() }, null, true);
    if (p.data && app.get().forceOffline) app.setForceOffline(false);
    if ((p.alt ?? 0) <= d.targetAltM) { // reached the target altitude: stand still for two more fixes (altitude = median of the last 3)
      clearInterval(timer);
      for (const k of [1, 2]) app.recordPosition({ lat: p.lat, lng: p.lng, alt: p.alt ?? null, acc: 8, at: app.now() + k * 130_000 }, null, true);
      onDone?.();
    }
  }, 900);
  return () => clearInterval(timer);
}
