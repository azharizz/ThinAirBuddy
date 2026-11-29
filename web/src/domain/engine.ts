// The rules engine: every DECISION in the app lives here, as plain code from published guidelines (PRODUCT.md §5.4).
// AI never decides. Mirrored 1:1 in android/.../domain/Engine.kt; both run shared/fixtures/setC + setD.
import defaults from '../../../shared/rules/defaults.json';

export type Rules = typeof defaults;
export type Scores = { headache: number; gi: number; fatigue: number; dizziness: number };
export type Flag = 'confusion' | 'ataxia' | 'drowsy' | 'breathless_rest' | 'cough_froth' | 'blue_lips' | 'worse_after_rest' | 'fast_breathing';
export type Verdict = 'ok' | 'no_higher' | 'go_down';
export type Band = 'none' | 'mild' | 'moderate' | 'severe';
export type Gait = 'ok' | 'wobbly' | 'cannot' | null;
export type Tests = { gait: Gait; breathsPerMin: number | null; observed: Flag[]; spo2?: number | null };
export type Prev = { total: number; ams: boolean } | null;

export const ZERO: Scores = { headache: 0, gi: 0, fatigue: 0, dizziness: 0 };
export const fromArray = (a: number[]): Scores => ({ headache: a[0], gi: a[1], fatigue: a[2], dizziness: a[3] });

/** Lowercase, strip accents, keep letters/digits/apostrophes, single spaces. */
export function normalize(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Whole-phrase match, skipped when one of the 3 words before it is a negation ("not confused", "no blue lips"). */
function findPhrase(text: string, phrase: string, negations: string[]): boolean {
  const t = ` ${text} `, p = ` ${normalize(phrase)} `;
  for (let i = t.indexOf(p); i >= 0; i = t.indexOf(p, i + 1)) {
    const before = t.slice(0, i).trim().split(' ').slice(-3);
    if (!before.some(w => negations.includes(w))) return true;
  }
  return false;
}

/** Step 0 of every check: red-flag words found by code, before any AI (PRODUCT.md §6.3). */
export function scanRedFlags(text: string, r: Rules = defaults): Flag[] {
  const t = normalize(text);
  return (Object.entries(r.redFlagKeywords) as [Flag, string[]][])
    .filter(([, phrases]) => phrases.some(p => findPhrase(t, p, r.negations))).map(([f]) => f);
}

/** Ambiguous words ("wobbly legs", "stumbling over rocks"): never a red flag by themselves, they make the walk test required. */
export function scanHints(text: string, r: Rules = defaults): Flag[] {
  const t = normalize(text);
  return (Object.entries(r.redFlagHintKeywords) as [string, string[] | string][]).filter(([k]) => k !== '_about')
    .filter(([, phrases]) => (phrases as string[]).some(p => findPhrase(t, p, r.negations))).map(([f]) => f as Flag);
}

/** 2018 Lake Louise AMS score: AMS = total >= 3 including >= 1 point of headache. */
export function lls(s: Scores, r: Rules = defaults): { total: number; ams: boolean; band: Band } {
  const total = s.headache + s.gi + s.fatigue + s.dizziness;
  const ams = total >= r.lls.amsMin && s.headache >= r.lls.headacheMin;
  const b = r.lls.bands;
  const band: Band = !ams ? 'none' : total >= b.severe[0] ? 'severe' : total >= b.moderate[0] ? 'moderate' : 'mild';
  return { total, ams, band };
}

/** Guided field tests -> red flags (code-scored taps). */
export function testFlags(t: Tests, r: Rules = defaults): Flag[] {
  const f: Flag[] = [];
  if (t.gait === 'wobbly' || t.gait === 'cannot') f.push('ataxia');
  if (t.breathsPerMin != null && t.breathsPerMin > r.breath.warnPerMin) f.push('fast_breathing');
  for (const o of t.observed) if (!f.includes(o)) f.push(o);
  return f;
}

/** Breaths per minute from one or two 30-second counts. */
export const breathsPerMin = (c1: number, c2?: number | null) => (c2 == null ? c1 * 2 : c1 + c2);

/** Tests only when needed: AMS, strong dizziness/fatigue, or the words hint at a red flag. Never when code already found one. */
export function needTests(s: Scores, hints: string[], codeFlags: Flag[], r: Rules = defaults): boolean {
  if (codeFlags.length) return false;
  return hints.length > 0 || lls(s, r).ams || s.dizziness >= 2 || s.fatigue >= 2;
}

/** The decision. Only cautious outcomes: ok / don't go higher / go down now. */
export function decideVerdict(s: Scores, flags: Flag[], prev: Prev, r: Rules = defaults) {
  const score = lls(s, r);
  const map = r.redFlagRule as Record<string, string>;
  if (flags.length) {
    const ruleIds = [...new Set(flags.map(f => map[f]))];
    return { verdict: 'go_down' as Verdict, ruleIds, ...score };
  }
  if (score.ams && prev?.ams && score.total > prev.total) return { verdict: 'go_down' as Verdict, ruleIds: ['R-WORSE'], ...score };
  if (score.ams) return { verdict: 'no_higher' as Verdict, ruleIds: ['R-AMS'], ...score };
  return { verdict: 'ok' as Verdict, ruleIds: ['R-OK'], ...score };
}

/** Ascent plan rules (WMS): above 3000 m, max ~500 m sleeping gain per night; a rest day after 3 ascending nights in a row. */
export function checkPlan(sleep: number[], r: Rules = defaults): { gain: number[]; rest: number[] } {
  const { ruleAboveM: above, maxSleepGainM: maxGain, maxAscendingNightsInRow: maxRow } = r.plan;
  const gain: number[] = [], rest: number[] = [];
  let streak = 0;
  for (let i = 1; i < sleep.length; i++) {
    const cur = sleep[i], prev = sleep[i - 1];
    if (cur > above && cur - prev > maxGain) gain.push(i);
    streak = cur > prev && cur > above ? streak + 1 : 0;
    if (streak > maxRow) rest.push(i);
  }
  return { gain, rest };
}

/** Warnings for tomorrow, shown on Today (F3). */
export function tomorrowWarnings(sleep: number[], today: number, todayVerdicts: Verdict[], r: Rules = defaults): string[] {
  const t = today + 1;
  if (t >= sleep.length) return [];
  const plan = checkPlan(sleep, r), w: string[] = [];
  if (plan.gain.includes(t)) w.push('R-GAIN');
  if (plan.rest.includes(t)) w.push('R-REST');
  if (sleep[t] > sleep[today] && todayVerdicts.some(v => v !== 'ok')) w.push('R-PERSON');
  return w;
}

/** How far down: the last altitude where they felt OK (>= 300 m lower), else the next pack altitude >= 300 m lower; never more than 1000 m needed. */
export function descentTarget(currentAltM: number, okAlts: number[], packSleepAlts: number[], r: Rules = defaults): number {
  const { minDropM, maxDropM } = r.descent;
  const ok = okAlts.find(a => currentAltM - a >= minDropM);
  const lower = packSleepAlts.filter(a => currentAltM - a >= minDropM);
  const target = ok ?? (lower.length ? Math.max(...lower) : currentAltM - minDropM);
  return Math.max(target, currentAltM - maxDropM);
}

/** Medicine questions are never answered on the device (PRODUCT.md §6.3 rule 3). */
export function isMedicineQuestion(text: string, r: Rules = defaults): boolean {
  const t = ` ${normalize(text)} `;
  return r.medicineWords.some(w => t.includes(` ${normalize(w)} `));
}

/** Evacuation message that fits one SMS (<=160 chars). */
export function smsEncode(e: { trip: string; person: string; verdict: Verdict; total: number | null; flags: string[]; lat: number | null; lng: number | null; at: number; altM?: number | null }): string {
  const d = new Date(e.at), hh = String(d.getUTCHours()).padStart(2, '0'), mm = String(d.getUTCMinutes()).padStart(2, '0');
  const s = `TAB EVAC ${e.trip} ${e.person} ${e.verdict.toUpperCase()} LLS${e.total ?? '-'} ${e.flags.join('+') || '-'}${e.altM != null ? ` ${e.altM}m` : ''} ${e.lat != null && e.lng != null ? `${e.lat.toFixed(4)},${e.lng.toFixed(4)}` : 'GPS?'} ${hh}${mm}Z`;
  return s.slice(0, 160);
}

// ---- geo (GPS trail = the way down) ----
export type Pt = { lat: number; lng: number; alt?: number | null; t: number };
export function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Battery-light trail: keep a point only after 25 m of movement or 2 minutes. */
export function addTrailPoint(trail: Pt[], p: Pt, minMoveM = 25, minGapMs = 120_000): Pt[] {
  const last = trail[trail.length - 1];
  if (last && haversineM(last, p) < minMoveM && p.t - last.t < minGapMs) return trail;
  return [...trail, p];
}
export const trailDistanceM = (pts: { lat: number; lng: number }[]) => pts.slice(1).reduce((s, p, i) => s + haversineM(pts[i], p), 0);

export type Place = { name: string; type: 'village' | 'lodge' | 'helipad' | 'clinic' | 'signal'; altM: number | null; lat: number; lng: number; note: string };
export function nearest<T extends { lat: number; lng: number }>(from: { lat: number; lng: number }, items: T[]): (T & { distM: number })[] {
  return items.map(i => ({ ...i, distM: haversineM(from, i) })).sort((a, b) => a.distM - b.distM);
}
