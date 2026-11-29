// QR pairing (F10, PRODUCT.md §6.9 Pair): offline, no account, payload <= ~1 KB.
//   follow link  -> a URL the family/agency open once (read-only web dashboard)
//   join code    -> a URL a trekker's own phone opens: becomes a companion (sees only themselves + the plan)
//   result code  -> the companion's self-check, scanned by the group phone (SMS-size)
//   plan code    -> the plan made on the website at home, scanned by the phone
import type { Flag, Scores } from '../domain/engine';
import type { Plan, PlanDay } from '../domain/plan';
import type { Lang } from '../domain/templates';
import type { Companion } from './app';

const V = 'TAB1';
const clean = (s: string) => s.replace(/[|;:]/g, ' ').trim();

export const followUrl = (origin: string, tripId: string) => `${origin}/#/follow/${tripId}`;

export function encodePlan(p: Plan): string {
  const days = p.days.map(d => `${clean(d.place)}:${d.altM ?? ''}${d.visit ? ':v' : ''}`).join(';');
  return [V, 'P', p.kind, clean(p.route ?? ''), p.startDate ?? '', `${clean(p.start.place)}:${p.start.altM}`, days].join('|');
}
export function encodeJoin(origin: string, c: Companion): string {
  return `${origin}/#/join/${encodeURIComponent([V, 'J', c.tripId, c.personId, clean(c.name), c.lang, clean(c.leader), c.plan].join('|'))}`;
}
const FLAG_CODES: Flag[] = ['confusion', 'ataxia', 'drowsy', 'breathless_rest', 'cough_froth', 'blue_lips', 'worse_after_rest', 'fast_breathing'];
export function encodeResult(tripId: string, personId: string, s: Scores, flags: Flag[], at: number): string {
  return [V, 'R', tripId, personId, `${s.headache},${s.gi},${s.fatigue},${s.dizziness}`, flags.map(f => FLAG_CODES.indexOf(f)).filter(i => i >= 0).join(','), Math.round(at / 60_000)].join('|');
}

export type Decoded =
  | { kind: 'plan'; plan: Omit<Plan, 'editedAt'> }
  | { kind: 'join'; companion: Companion }
  | { kind: 'result'; tripId: string; personId: string; scores: Scores; flags: Flag[]; at: number }
  | { kind: 'follow'; tripId: string }
  | { kind: 'unknown' };

/** Accepts a raw payload or a URL containing one. Code validates every field; anything odd -> unknown. */
export function decode(raw: string): Decoded {
  let t = raw.trim();
  const f = t.match(/#\/follow\/(t-[0-9a-f]{20})\b/);
  if (f) return { kind: 'follow', tripId: f[1] };
  const j = t.match(/#\/join\/(.+)$/);
  if (j) { try { t = decodeURIComponent(j[1]); } catch { return { kind: 'unknown' }; } }
  const a = t.split('|');
  if (a[0] !== V) return { kind: 'unknown' };
  const int = (x: string) => (/^-?\d+$/.test(x) ? parseInt(x, 10) : null);
  if (a[1] === 'P' && a.length === 7 && ['A', 'B', 'C'].includes(a[2])) {
    const [sp, sa] = a[5].split(':');
    const days: PlanDay[] = a[6] ? a[6].split(';').map(d => { const [place, alt, v] = d.split(':'); return { place, altM: int(alt ?? ''), visit: v === 'v', src: 'manual' as const }; }) : [];
    if (int(sa ?? '') == null || days.some(d => !d.place || (d.altM != null && (d.altM < -100 || d.altM > 8900)))) return { kind: 'unknown' };
    return { kind: 'plan', plan: { kind: a[2] as Plan['kind'], route: a[3] || null, startDate: /^\d{4}-\d{2}-\d{2}$/.test(a[4]) ? a[4] : null, start: { place: sp, altM: int(sa)! }, days } };
  }
  if (a[1] === 'J' && a.length >= 8 && /^t-[0-9a-f]{20}$/.test(a[2]) && (a[5] === 'en' || a[5] === 'es'))
    return { kind: 'join', companion: { tripId: a[2], personId: a[3], name: a[4], lang: a[5] as Lang, leader: a[6], plan: a.slice(7).join('|') } };
  if (a[1] === 'R' && a.length === 7) {
    const sc = a[4].split(',').map(int);
    const at = int(a[6]);
    if (sc.length !== 4 || sc.some(x => x == null || x < 0 || x > 3) || at == null) return { kind: 'unknown' };
    const flags = a[5] ? a[5].split(',').map(x => FLAG_CODES[int(x) ?? -1]).filter(Boolean) : [];
    return { kind: 'result', tripId: a[2], personId: a[3], scores: { headache: sc[0]!, gi: sc[1]!, fatigue: sc[2]!, dizziness: sc[3]! }, flags, at: at * 60_000 };
  }
  return { kind: 'unknown' };
}
