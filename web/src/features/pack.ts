// Trek Pack agent (F1, PRODUCT.md §6.3): max 3 cloud rounds at Setup.
//   ① packRead  (cloud)              itinerary text -> day-by-day sleeping altitudes
//   ② packFix   (cloud, only if ① failed validation)
//   ② or ③ packPlaces (cloud, Maps grounding) -> villages, helipads, clinics, signal spots
// Then CODE validates everything (numbers, order, distance from the route) and runs the plan rules.
// The cloud sees only the itinerary: never names, medicines or health notes.
import { checkPlan, nearest, type Place, type Rules } from '../domain/engine';
import type { InferenceRouter } from './inferenceRouter';

export type Day = { day: number; place: string; sleepAltM: number; maxAltM: number; lat: number | null; lng: number | null };
export type Pack = { routeName: string; itineraryText: string; days: Day[]; places: Place[]; source: string; bbox: [number, number, number, number]; builtBy: 'cloud' | 'demo'; builtAt: number };
export type PackResult = { status: 'ok' | 'needs_signal' | 'failed'; pack?: Pack; calls: number; warnings: { gain: number[]; rest: number[] }; errors: string[] };

/** Code validation of the agent's plan: integers, days in order from 0, maxAlt >= sleepAlt. */
export function validateDays(days: Day[]): string[] {
  const e: string[] = [];
  if (!days.length) e.push('no days');
  days.forEach((d, i) => {
    if (d.day !== i) e.push(`day ${i}: expected day number ${i}`);
    if (!Number.isInteger(d.sleepAltM) || !Number.isInteger(d.maxAltM)) e.push(`day ${i}: altitude not an integer`);
    if (d.maxAltM < d.sleepAltM) e.push(`day ${i}: maxAltM < sleepAltM`);
  });
  return e;
}

/** Keep only places near the route (<= 25 km from a day with coordinates) with sane coordinates. */
export function keepNearRoute(places: Place[], days: Day[], maxKm = 25): Place[] {
  const pts = days.filter(d => d.lat != null && d.lng != null).map(d => ({ lat: d.lat!, lng: d.lng! }));
  return places.filter(p => Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && (!pts.length || nearest(p, pts)[0].distM <= maxKm * 1000));
}

export function bboxOf(pts: { lat: number; lng: number }[], padDeg = 0.04): [number, number, number, number] {
  const lats = pts.map(p => p.lat), lngs = pts.map(p => p.lng);
  return [Math.min(...lngs) - padDeg, Math.min(...lats) - padDeg, Math.max(...lngs) + padDeg, Math.max(...lats) + padDeg];
}

export async function buildPack(itineraryText: string, router: InferenceRouter, rules: Rules, now = Date.now()): Promise<PackResult> {
  let calls = 0;
  const empty = { gain: [], rest: [] };
  const read = await router.run<{ routeName: string; days: Day[] }>('packRead', { text: itineraryText });
  calls++;
  if (read.status === 'queued') return { status: 'needs_signal', calls: 0, warnings: empty, errors: ['no signal'] };
  let plan = read.status === 'ok' ? read.data! : null;
  let errors = plan ? validateDays(plan.days) : (read.errors ?? ['invalid']);
  if (errors.length) {
    const fix = await router.run<{ routeName: string; days: Day[] }>('packFix', { text: read.raw ?? JSON.stringify(plan), vars: { errors: errors.join('; ') } });
    calls++;
    plan = fix.status === 'ok' ? fix.data! : null;
    errors = plan ? validateDays(plan.days) : (fix.errors ?? ['invalid']);
    if (errors.length) return { status: 'failed', calls, warnings: empty, errors };
  }
  const days = plan!.days.map(d => ({ ...d, lat: d.lat ?? null, lng: d.lng ?? null }));
  const firstWithCoords = days.find(d => d.lat != null && d.lng != null && d.sleepAltM > 2000) ?? days.find(d => d.lat != null);
  const route = days.map(d => `day ${d.day}: ${d.place} (${d.sleepAltM} m)`).join('\n');
  const pl = await router.run<{ places: Place[] }>('packPlaces', { text: route, location: firstWithCoords ? { lat: +firstWithCoords.lat!.toFixed(2), lng: +firstWithCoords.lng!.toFixed(2) } : undefined });
  calls++;
  const places = pl.status === 'ok' ? keepNearRoute(pl.data!.places, days) : [];
  const pts = [...days.filter(d => d.lat != null).map(d => ({ lat: d.lat!, lng: d.lng! })), ...places];
  const pack: Pack = {
    routeName: plan!.routeName, itineraryText, days, places,
    source: `Built by Gemini with Google Maps grounding on ${new Date(now).toISOString().slice(0, 10)}. Check altitudes with your guide.`,
    bbox: pts.length ? bboxOf(pts) : [0, 0, 0, 0], builtBy: 'cloud', builtAt: now,
  };
  return { status: 'ok', pack, calls, warnings: checkPlan(days.map(d => d.sleepAltM), rules), errors: pl.status === 'ok' ? [] : ['places: ' + pl.status] };
}
