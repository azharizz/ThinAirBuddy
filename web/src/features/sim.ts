// Simulator (every build; its panel sits outside the app UI): changes the INPUTS a real trip would give the app — the clock,
// GPS (walked like people walk: trail pace, a tea break, GPS noise), signal, on-device AI availability, cloud health, the
// night low, oxygen gauge reads, what a person SAYS. It never does the human's part (the check, confirming the scores,
// the walk test) and never sets an output (score, verdict, rule, Next button): that's the real app and the real AI.
import { haversineM } from '../domain/engine';
import { lookupPlace } from '../domain/plan';
import type { App } from './app';
import { freezeStorage } from '../adapters/browser';

const MIN = 60_000, H = 60 * MIN, KEY = 'tab:sim:clock';

// ---------- clock: one offset, shared by every tab of this browser ----------
let offset = Number(localStorage.getItem(KEY)) || 0;
addEventListener('storage', e => { if (e.key === KEY) offset = Number(e.newValue) || 0; });
export const simNow = () => Date.now() + offset;
export const simOffset = () => offset;
function setOffset(app: App, ms: number, standingStill = true) {
  const from = simNow();
  offset = ms; localStorage.setItem(KEY, String(ms));
  // A real phone keeps logging GPS while standing still (every 2 min; here every 30 min, enough for night medians).
  const p = app.get().pos;
  if (standingStill && p && simNow() > from) {
    for (let t = from + 30 * MIN; t < simNow(); t += 30 * MIN) app.recordPosition({ ...p, at: t }, null, true);
    app.recordPosition({ ...p, at: simNow() }, null, true);
  }
  app.replace(s => ({ ...s })); // re-render everything that reads app.now()
  void app.syncNow();
}
export const advance = (app: App, ms: number, standingStill = true) => setOffset(app, offset + ms, standingStill);
/** Back to real time: the simulated future (track, checks, notes, simulated weather stamped after now) is dropped,
 *  as it never happened. Data already sent to the cloud stays there. */
export function realTime(app: App) {
  offset = 0; localStorage.setItem(KEY, '0');
  const now = Date.now();
  app.replace(s => {
    const trail = s.trail.filter(p => p.t <= now), last = trail[trail.length - 1];
    return { ...s, trail, checks: s.checks.filter(c => c.at <= now), events: s.events.filter(e => e.at <= now),
      people: s.people.map(p => ({ ...p, nextCheckAt: p.nextCheckAt && p.nextCheckAt > now + 12 * H ? null : p.nextCheckAt })),
      pos: s.pos && s.pos.at > now ? (last ? { lat: last.lat, lng: last.lng, alt: last.alt ?? null, acc: 8, at: last.t } : null) : s.pos,
      weather: s.weather?.source === 'sim' ? null : s.weather };
  });
  void app.syncNow();
}
/** "Sleep until the next alarm": the earliest re-check (night, descent), else 07:00 for the morning check. */
export function untilNextAlarm(app: App) {
  const s = app.get(), now = app.now();
  const at = [...s.people.map(p => p.nextCheckAt), s.descent?.nextAt].filter((t): t is number => t != null && t > now).sort((a, b) => a - b)[0];
  if (at) advance(app, at - now + MIN); else jumpTo(app, 7);
}
/** Jump forward to the next hh:mm (today, or tomorrow if already past). */
export function jumpTo(app: App, h: number, m = 0) {
  const d = new Date(simNow()); d.setHours(h, m, 0, 0);
  if (d.getTime() <= simNow()) d.setDate(d.getDate() + 1);
  advance(app, d.getTime() - simNow());
}

// ---------- GPS source: this device's real GPS, or the simulator's (the real watcher ignores fixes meanwhile) ----------
const GPS = 'tab:sim:gps';
export const gpsSimulated = () => localStorage.getItem(GPS) === '1';
export function setGpsSimulated(app: App, on: boolean) { localStorage.setItem(GPS, on ? '1' : '0'); app.replace(s => ({ ...s })); }

// ---------- on-device AI + cloud health: breaks the REAL AI adapter on purpose, never replaces its answers ----------
export type CloudMode = 'ok' | 'slow' | 'fail';
export type NanoMode = 'real' | 'downloading' | 'unavailable';
let cloud: CloudMode = 'ok', nano: NanoMode = 'real', wrapped = false;
export const cloudMode = () => cloud;
export const nanoMode = () => nano;
function wrap(app: App) {
  if (wrapped) return; wrapped = true;
  const inf = app.adapters.inference, status = inf.onDeviceStatus.bind(inf), gen = inf.generate.bind(inf);
  inf.onDeviceStatus = async () => nano === 'real' ? status() : nano;
  inf.generate = async r => {
    const isCloud = r.mode.endsWith('cloud');
    if (isCloud && cloud === 'fail') throw new Error('simulated: cloud error');
    if (isCloud && cloud === 'slow') await new Promise(ok => setTimeout(ok, app.rules.timeouts.cloudMs + 500));
    if (!isCloud && nano !== 'real') throw new Error('simulated: no on-device model');
    return gen(r);
  };
}
export async function setNano(app: App, m: NanoMode) { wrap(app); nano = m; await app.checkDevice(); }
export function setCloud(app: App, m: CloudMode) { wrap(app); cloud = m; app.replace(s => ({ ...s })); }

// ---------- GPS: walk the plan with real breadcrumbs (time moves with you) ----------
type Stop = { name: string; lat: number; lng: number; alt: number };
export function stops(app: App): Stop[] {
  const seen = new Set<string>(), p = app.get().plan;
  if (!p) return [];
  const g = lookupPlace(p.start.place), start = g?.lat != null && g.lng != null ? [{ place: p.start.place, altM: p.start.altM, lat: g.lat, lng: g.lng }] : [];
  return [...start, ...p.days]// the start (trailhead) first, then each night's village
    .filter(d => !('visit' in d && d.visit) && d.lat != null && d.lng != null && d.altM)
    .map(d => ({ name: d.place.replace(/\s*\(.*\)/, ''), lat: d.lat!, lng: d.lng!, alt: d.altM! }))
    .filter(s => !seen.has(s.name) && seen.add(s.name));
}
export function hereStop(app: App): Stop | null { return here(app); }
function here(app: App): Stop | null {
  const p = app.get().pos, list = stops(app);
  if (!p) return null;
  return { name: app.placeHere() ?? '', lat: p.lat, lng: p.lng, alt: p.alt ?? app.altNow() ?? list[0]?.alt ?? 0 };
}
export function nextStop(app: App): Stop | null {
  const list = stops(app), h = here(app);
  if (!h) return list[0] ?? null;
  const i = list.findIndex(s => s.name === h.name);
  return i >= 0 ? list[i + 1] ?? null : list.find(s => s.alt > h.alt) ?? null;
}
const jitter = (m: number) => (Math.random() - 0.5) * 2 * m;
/** A GPS fix with real-world noise: about ±10 m position, ±12 m altitude (phone GPS). */
const fix = (app: App, s: { lat: number; lng: number; alt: number }, noisy = true) => app.recordPosition({
  lat: s.lat + (noisy ? jitter(0.00009) : 0), lng: s.lng + (noisy ? jitter(0.0001) : 0), alt: Math.round(s.alt + (noisy ? jitter(12) : 0)), acc: noisy ? 8 + Math.round(Math.random() * 12) : 8, at: app.now() }, 0, true);
/** Minutes on the trail at altitude: winding path (x1.4) at 2.5 km/h, +1 h per 300 m up, +1 h per 600 m down. */
export function trailMinutes(from: Stop, to: Stop) {
  const km = haversineM(from, to) / 1000 * 1.4, up = Math.max(0, to.alt - from.alt), down = Math.max(0, from.alt - to.alt);
  return Math.round((km / 2.5 + up / 300 + down / 600) * 60);
}
/** Walk to `to` like a group does: leave after breakfast (08:00; not after 17:00), 10-min GPS breadcrumbs at trail pace,
 *  a 30-min tea break half way, then stay at the village (arrival is detected by the real code after 15 min there). */
export function walkTo(app: App, to: Stop, onDone: () => void): () => void {
  setGpsSimulated(app, true);
  const h = new Date(app.now()).getHours();
  if (h < 8 || h >= 17) jumpTo(app, 8);
  const from = here(app) ?? to;
  const steps = Math.max(3, Math.round(trailMinutes(from, to) / 10)), tea = Math.floor(steps / 2);
  const plan: ({ f: number } | 'stay')[] = [];
  for (let k = 1; k <= steps; k++) { plan.push({ f: k / steps }); if (k === tea) plan.push('stay', 'stay', 'stay'); }
  plan.push('stay', 'stay', 'stay');
  let i = 0, at = { lat: from.lat, lng: from.lng, alt: from.alt };
  const t = setInterval(() => {
    const step = plan[i++];
    if (!step) { clearInterval(t); onDone(); return; }
    advance(app, 10 * MIN, false); // walking: the walk's own fix below is the only GPS point
    if (step !== 'stay') at = { lat: from.lat + (to.lat - from.lat) * step.f, lng: from.lng + (to.lng - from.lng) * step.f, alt: from.alt + (to.alt - from.alt) * step.f };
    fix(app, at);
  }, 350);
  return () => clearInterval(t);
}
/** Teleport (a jeep, a cable car): one fix, no walking. The glitch filter would drop it from real GPS. */
/** Too far to walk in a day (> 25 km straight line, e.g. Kathmandu -> Lukla): the group flies or drives. */
export const tooFarToWalk = (from: Stop | null, to: Stop) => !!from && haversineM(from, to) > 25_000;
/** A flight or jeep leg: leaves in the morning, about 3 h door to door, one fix on arrival. */
export function travelTo(app: App, to: Stop) {
  const h = new Date(app.now()).getHours();
  if (h < 6 || h >= 15) jumpTo(app, 7);
  advance(app, 3 * H);
  teleport(app, to);
}
export const teleport = (app: App, s: Stop) => { setGpsSimulated(app, true); fix(app, s, false); advance(app, 20 * MIN); fix(app, s); };

// ---------- weather ----------
export function setNightLow(app: App, lowC: number) {
  const date = new Date(app.now()).toLocaleDateString('en-CA');
  const names = new Set([app.placeHere(), ...stops(app).map(s => s.name)].filter(Boolean) as string[]);
  app.replace(s => ({ ...s, weather: { savedAt: app.now(), source: 'sim', nights: [...names].map(place => ({ place, date, lowC })) } }));
}

// ---------- oxygen: gauge reads, as the guide would type them ----------
export function startOxygen(app: App) {
  if (!app.get().oxygen.cylinders.length) app.setCylinders([{ litres: 4, startBar: 300 }, { litres: 4, startBar: 300 }]);
  app.setFlow(2);
  app.startCylinder(0);
}
/** 30 min later, the gauge shows the drop for the set flow (×1.6 = a leak). */
export function gaugeAfter30(app: App, factor = 1) {
  const o = app.get().oxygen; if (o.inUse == null || !o.flowLpm) return false;
  const c = o.cylinders[o.inUse], last = o.reads.filter(r => r.cyl === o.inUse).sort((a, b) => b.at - a.at)[0];
  advance(app, 30 * MIN);
  app.logGauge({ gaugeBar: Math.max(0, Math.round((last?.gaugeBar ?? c.startBar) - factor * o.flowLpm * 30 / c.litres)), tempC: app.tempNow() ?? 15 });
  return true;
}

// ---------- what a person says: typed here, it reaches the Check screen as if spoken into the mic ----------
let pendingSay: { personId: string; text: string } | null = null;
export function takeSay(personId: string) { const p = pendingSay; if (p?.personId !== personId) return null; pendingSay = null; return p.text; }
/** Also tells an already-open Check screen (same page: no navigation happens). */
export const say = (personId: string, text: string) => { pendingSay = { personId, text }; setTimeout(() => dispatchEvent(new Event('sim-say'))); return `#/check/${personId}`; };

// ---------- setup, in the order a real group does it (each step calls the same app function as the real screen) ----------
/** A brand-new install, in every tab of this browser: all saved app data (trip, people, checks, track, outbox, simulated
 *  clock/GPS, the offline cloud cache) is deleted and the page reloads. Data already sent to the real cloud stays there. */
const FRESH = 'tab:sim:fresh';
addEventListener('storage', e => { if (e.key === FRESH && e.newValue) { freezeStorage(); location.hash = '#/today'; location.reload(); } });
export async function freshInstall() {
  freezeStorage();
  for (const k of Object.keys(localStorage)) if (k.startsWith('tab:') && k !== 'tab:sim:open') localStorage.removeItem(k);
  // Firebase's own caches stay: deleting them under another open tab hangs Firestore, and a new trip id starts clean anyway.
  for (const d of await indexedDB.databases?.() ?? []) if (d.name && !/^(firestore|firebase)/.test(d.name)) indexedDB.deleteDatabase(d.name);
  // a new install has no saved maps either
  try { for (const k of await caches.keys()) if (k.startsWith('tab-maps')) await caches.delete(k); } catch { /* no Cache Storage */ }
  localStorage.setItem(FRESH, String(Date.now())); localStorage.removeItem(FRESH); // tells the other tabs to reload
  location.hash = '#/today'; location.reload();
}
/** The guide picks a route and the day the walking starts (0 = today, 2 = started 2 days ago). */
export function setTrip(app: App, route: string, startedDaysAgo: number) {
  app.pickRoute(route);
  const d = new Date(app.now()); d.setDate(d.getDate() - startedDaysAgo);
  app.setStartDate(d.toLocaleDateString('en-CA'));
}
/** Made-up trekkers (synthetic, PRODUCT.md §1.3 rule 7), added one at a time like the guide types them in. */
export const TREKKERS = [
  { name: 'Dawa', age: 31, lang: 'en', meds: '', notes: 'guide, holds the group phone', device: 'this' },
  { name: 'Sofia', age: 58, lang: 'es', meds: 'blood-pressure tablet (amlodipine), daily', notes: 'first time at altitude', device: 'none' },
  { name: 'Tom', age: 26, lang: 'en', meds: '', notes: 'wants to skip the rest day', device: 'companion' },
  { name: 'Mia', age: 44, lang: 'en', meds: 'asthma inhaler (salbutamol) when needed', notes: '', device: 'companion' },
  { name: 'Luis', age: 35, lang: 'es', meds: '', notes: 'ran a marathon last month', device: 'none' },
] as const;
export const addTrekker = (app: App, t: typeof TREKKERS[number]) => app.addPerson({ ...t });
/** The group is at the trailhead (the plan's start, or day 1). */
export function atTrailhead(app: App) { const s = stops(app)[0]; if (s) teleport(app, s); }
