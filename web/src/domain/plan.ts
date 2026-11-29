// Plan (F1/F3, PRODUCT.md §5.4, §6.17): day list + ascent-rule warnings. Plain code, no AI, works offline.
// Mirrored in android/.../domain/Plan.kt. Golden cases: plan.test.ts (+ the older setC fixtures via checkPlan).
import defaults from '../../../shared/rules/defaults.json';
import routesData from '../../../shared/routes/routes.json';
import { normalize, type Rules } from './engine';

export type Kind = 'A' | 'B' | 'C';
/** Where a day's place data came from: route template, typed, AI, place search, map pin, or GPS on arrival. */
export type DaySrc = 'route' | 'manual' | 'ai_device' | 'ai_cloud' | 'lookup' | 'map' | 'gps';
/** One night of the plan. visit=true: a day visit (cable car), not a sleeping altitude. */
export type PlanDay = { place: string; altM: number | null; visit?: boolean; src: DaySrc; lat?: number | null; lng?: number | null };
export type Plan = { kind: Kind; route: string | null; start: { place: string; altM: number }; days: PlanDay[]; startDate: string | null; editedAt: number };
/** lvl r = breaks a rule, a = watch, i = information (day visit). */
export type Warn = { lvl: 'r' | 'a' | 'i'; rule: string; msg: string };

export const ROUTES = routesData.routes as Record<string, { kind: Kind; start: { place: string; altM: number }; days: (string | number | boolean)[][] }>;
export const KINDS = routesData.kinds as Record<Kind, { label: string; icon: string; hint: string; routes: string[] }>;
const GAZ = routesData.gazetteer as Record<string, (number | null)[]>;

/** Places found online on this phone (place search / map pin), kept for offline use: exact name match only. */
const LEARNED: Record<string, [number | null, number, number]> = {};
export const placeKey = (name: string) => normalize(name.replace(/\(.*?\)/g, ''));
export function learnPlace(name: string, altM: number | null, lat: number, lng: number) { const k = placeKey(name); if (k) LEARNED[k] = [altM, lat, lng]; }
export function forgetLearned() { for (const k of Object.keys(LEARNED)) delete LEARNED[k]; }

/** Offline lookup: the bundled gazetteer, then places learned on this phone. "Namche Bazaar (rest)" -> namche. Unknown -> null (never invented). */
export function lookupPlace(name: string): { altM: number | null; lat: number | null; lng: number | null } | null {
  const n = placeKey(name);
  if (!n) return null;
  const key = Object.keys(GAZ).sort((a, b) => b.length - a.length).find(k => n === k || n.includes(k));
  if (key) { const [altM, lat, lng] = GAZ[key]; return { altM, lat, lng }; }
  const l = LEARNED[n];
  return l ? { altM: l[0], lat: l[1], lng: l[2] } : null;
}

export function routePlan(name: string, now = Date.now(), startDate: string | null = null): Plan {
  const r = ROUTES[name];
  return {
    kind: r.kind, route: name, start: r.start, startDate, editedAt: now,
    days: r.days.map(([place, altM, visit]) => {
      const g = lookupPlace(String(place));
      return { place: String(place), altM: Number(altM), visit: visit === true, src: 'route' as const, lat: g?.lat ?? null, lng: g?.lng ?? null };
    }),
  };
}

const isRest = (d: PlanDay) => /\brest\b|descanso/i.test(d.place);

/**
 * Ascent rules per night (index = day 1..n). Above 3,000 m: sleep max +500 m per night (WMS), red if no rest day
 * follows, amber if one does; a 4th climbing night in a row above 3,000 m = add a rest day; a single jump of
 * >1,500 m (vehicle) can't be split = amber "rest 48 h"; a day visit is skipped by the sleeping rules (§6.17).
 */
export function planWarnings(days: PlanDay[], startAltM: number, r: Rules = defaults): (Warn | null)[] {
  const { ruleAboveM: above, maxSleepGainM: maxGain, maxAscendingNightsInRow: maxRow } = r.plan;
  const w: (Warn | null)[] = [];
  let streak = 0, last = startAltM;
  days.forEach((d, i) => {
    w[i] = null;
    if (!d.altM) { w[i] = { lvl: 'r', rule: 'R-MISSING', msg: 'Altitude missing: type it in (the app never guesses).' }; return; }
    if (d.visit) { w[i] = { lvl: 'i', rule: 'R-VISIT', msg: `Day visit to ${d.altM.toLocaleString('en')} m, not a night there. Altitude sickness takes 2–12 h to build (CDC); the risk is the thin air itself. Go up only if everyone feels OK, check at the top, anyone unwell takes the next car down. Heart or lung illness, or pregnancy: ask a doctor first.` }; return; }
    const gain = d.altM - last, next = days[i + 1];
    const restAfter = !!next && !!next.altM && !next.visit && next.altM <= d.altM;
    if (d.altM > above && gain > 1500) w[i] = { lvl: 'a', rule: 'R-JUMP', msg: `+${gain.toLocaleString('en')} m in one go (by vehicle) can't be split. Rest 48 h, don't go higher; sleep lower first if you can (CDC).` };
    else if (d.altM > above && gain > maxGain) w[i] = restAfter
      ? { lvl: 'a', rule: 'R-GAIN', msg: `+${gain} m above 3,000 m (rule: max ${maxGain} m). A rest day follows, which helps.` }
      : { lvl: 'r', rule: 'R-GAIN', msg: `+${gain} m above 3,000 m (rule: max ${maxGain} m) and no rest day after.` };
    streak = d.altM > above && gain > 0 ? streak + 1 : 0;
    if (streak > maxRow && !w[i]) w[i] = { lvl: 'a', rule: 'R-REST', msg: `Climbing night ${streak} in a row above 3,000 m: add a rest day (WMS).` };
    last = d.altM;
  });
  return w;
}

/** Insert a rest day (same place, same altitude) after day i. */
export function addRestAfter(days: PlanDay[], i: number): PlanDay[] {
  const d = days[i];
  const rest: PlanDay = { ...d, place: `${d.place.replace(/\s*\(rest\)/i, '')} (rest)`, src: 'manual', visit: false };
  return [...days.slice(0, i + 1), rest, ...days.slice(i + 1)];
}

/** Sleeping altitudes as numbers (for "tomorrow" warnings); visit days are skipped. */
export const sleepAlts = (p: Plan) => [p.start.altM, ...p.days.filter(d => !d.visit).map(d => d.altM ?? 0)];

/** Day index of today in the plan (0 = first night). null when the trip has no start date or is outside it. */
export function planDayIndex(p: Plan, now: number): number | null {
  if (!p.startDate) return null;
  const i = Math.floor((now - Date.parse(p.startDate + 'T00:00:00')) / 86_400_000);
  return i >= 0 && i < p.days.length ? i : null;
}

/** AI fill, code half: [{place, rest?, altM?}] -> altitudes from the gazetteer; a cloud altM only for places it doesn't know
 *  (Nano's numbers are never used); unknown places stay blank. */
export function daysFromNames(items: { place: string; rest?: boolean; altM?: number | null }[], src: DaySrc): PlanDay[] {
  const out: PlanDay[] = [];
  for (const it of items) {
    const prev = out[out.length - 1];
    const name = it.place.trim();
    // A rest night = the same place as the night before (or no place). The model's own rest flag is not trusted:
    // Nano marks almost every night "rest", which would copy the first place over and over.
    const base = (s: string) => s.replace(/\s*\(.*?\)/g, '').trim().toLowerCase();
    if (prev && (!name || /^rest( day)?$/i.test(name) || base(name) === base(prev.place))) { out.push({ ...prev, place: `${prev.place.replace(/\s*\(rest\)/i, '')} (rest)`, src }); continue; }
    if (!name) continue;
    const g = lookupPlace(name);
    out.push({ place: name.replace(/\b\p{L}/gu, c => c.toUpperCase()), altM: g?.altM ?? (src === 'ai_cloud' && it.altM && it.altM > 0 ? it.altM : null), lat: g?.lat ?? null, lng: g?.lng ?? null, src });
  }
  return out;
}
export { isRest };
