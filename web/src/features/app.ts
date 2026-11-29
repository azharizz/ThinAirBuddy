// App controller (PRODUCT.md §6.9): Today is home, nothing blocks it. State + every action of the loop.
// Names, medicines, own words, voice notes and the raw GPS trail stay ONLY on this device;
// the outbox sends person codes, scores, rule ids, the last GPS point and code-assembled facts.
import defaults from '../../../shared/rules/defaults.json';
import demoPack from '../../../shared/demo/ebc-pack.json';
import { descentTarget, haversineM, isMedicineQuestion, nearest, smsEncode, type Flag, type Place, type Rules, type Scores, type Tests, type Verdict } from '../domain/engine';
import { lastCheckText, type LastCheck } from '../domain/history';
import { oxygenPlan, type GaugeRead, type Oxygen } from '../domain/oxygen';
import { addRestAfter, daysFromNames, forgetLearned, learnPlace, lookupPlace, planWarnings, routePlan, type DaySrc, type Plan, type PlanDay } from '../domain/plan';
import { descentInfo, factsText, placeName, trackFacts, type Named, type TrackPt } from '../domain/track';
import type { Lang } from '../domain/templates';
import type { Adapters, GeoHit } from '../ports';
import { analyzeWords, finishCheck, type CheckOutcome, type Source, type WordsResult } from './check';
import { createInferenceRouter, type RunLog } from './inferenceRouter';
import { flush, type Answer, type Job } from './outbox';
import { NOW_FRESH_MS, REFRESH_MS, STALE_MS, fetchForecast, mergeForecast, nightAt, placesKey, type Night, type Weather } from './weather';

export type Device = 'this' | 'companion' | 'none';
export type Person = { id: string; code: string; name: string; age: number | null; lang: Lang; meds: string; notes: string; device: Device; paired: boolean; nextCheckAt: number | null };
export type CheckRec = CheckOutcome & {
  id: string; personId: string; at: number; altM: number | null; lat: number | null; lng: number | null; words: string; tests: Tests | null;
  by: 'group' | 'companion'; descentAltM: number | null;
  /** A red flag stopped the check before scoring: total is not a score (never show it as 0/12). */
  unscored?: boolean;
};
export type Descent = { personId: string; startedAt: number; startAltM: number; targetAltM: number; targetName: string | null; sleptThere?: boolean; reach: { name: string | null; lat: number; lng: number } | null; etaMin: number | null; nextAt: number; rechecks: { at: number; how: 'better' | 'same' | 'worse' }[] };
export type IncidentEvent = { id: string; at: number; type: 'oxygen' | 'symptom' | 'medicine' | 'walking' | 'other' | 'note'; detail: string; source: Source; personId: string | null };
export type Follower = { id: string; role: 'family' | 'agency' | 'friend'; lang: Lang; at: number };
export type Suggestion = { at: number; note: string; items: { day: number; action: 'add_rest' | 'set_alt'; altM: number | null; reason: string }[]; source: 'cloud' };
export type MedAnswer = Answer & { read: boolean };
export type Companion = { tripId: string; leader: string; personId: string; name: string; lang: Lang; plan: string };
export type Report = { status: 'draft' | 'approved'; at: number };
export type Pos = { lat: number; lng: number; alt: number | null; acc: number; at: number };
export type State = {
  tripId: string; groupCode: string; plan: Plan | null; people: Person[]; checks: CheckRec[]; trail: TrackPt[]; jobs: Job[];
  answers: MedAnswer[]; oxygen: Oxygen; descent: Descent | null; descentEndedAt?: number; events: IncidentEvent[]; followers: Follower[];
  suggestion: Suggestion | null; recheckedAt: number; weather: Weather | null; reviews: Record<string, { text: string; at: number; n: number }>;
  summaries: Record<string, number>; report: Report | null; snoozed: Record<string, number>; shareNames: boolean; companion: Companion | null;
  logs: RunLog[]; online: boolean | null; forceOffline: boolean; deviceStatus: string; pos: Pos | null; lastSync: number | null; lastSyncPlace: string | null;
  /** Places found online on this phone (name -> altitude, lat, lng), so they work offline later. */
  places: Record<string, [number | null, number, number]>;
};

const hex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('').slice(0, n);
export const newId = () => hex(16);
const H = 3_600_000, MIN = 60_000;
const NO_OXY: Oxygen = { cylinders: [], inUse: null, since: null, flowLpm: null, reads: [] };
const fresh = (): State => ({
  tripId: `t-${hex(20)}`, groupCode: `TAB-${hex(4).toUpperCase()}`, plan: null, people: [], checks: [], trail: [], jobs: [], answers: [],
  oxygen: NO_OXY, descent: null, events: [], followers: [], suggestion: null, recheckedAt: 0, weather: null, reviews: {}, summaries: {},
  report: null, snoozed: {}, shareNames: false, companion: null, logs: [], online: null, forceOffline: false, deviceStatus: 'unknown',
  pos: null, lastSync: null, lastSyncPlace: null, places: {},
});
const VERDICT_WORDS: Record<string, string> = { ok: 'OK to continue', no_higher: "don't go higher, rest", go_down: 'go down now' };
const hhmmLocal = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const LANG_NAME: Record<Lang, string> = { en: 'English', es: 'Spanish' };
const WORD_NUM: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', half: '0.5',
  uno: '1', una: '1', dos: '2', tres: '3', cuatro: '4', cinco: '5', seis: '6', siete: '7', ocho: '8', nueve: '9', diez: '10' };
const TIME_SAID = /\b(ago|minutes?|mins?|hours?|hrs?|hace|minutos?|horas?)\b/i;
/** Numbers the person actually said, as digits ("two litres" -> 2). Anything else the AI writes becomes "?". */
export const spokenNumbers = (t: string) => [...(t.match(/\d+(?:[.,]\d+)?/g) ?? []), ...t.toLowerCase().split(/[^a-záéíóúñ]+/).map(w => WORD_NUM[w]).filter(Boolean)];
/** Help places bundled offline for the demo route (OSM-style data: clinics in season, helipads). Never Google Maps output. */
const HELP: Place[] = (demoPack.places as Place[]).filter(p => p.type === 'clinic' || p.type === 'helipad');

export function createApp(adapters: Adapters, rules: Rules = defaults, prompts?: Record<string, string>, now = () => Date.now()) {
  const saved = adapters.storage.load<Partial<State>>('state3');
  let state: State = { ...fresh(), ...(saved ?? {}), logs: [], online: null };
  if (!saved) adapters.storage.save('state3', state);
  forgetLearned(); for (const [k, [a, la, lo]] of Object.entries(state.places)) learnPlace(k, a, la, lo);
  const subs = new Set<() => void>();
  const get = () => state;
  const set = (f: (s: State) => State) => {
    state = f(state);
    const { logs, online, ...keep } = state; // logs and online are per session
    adapters.storage.save('state3', keep);
    subs.forEach(s => s());
  };
  const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
  /** Another tab of this browser saved the state: take it as-is, without saving again (no ping-pong between tabs). */
  const adopt = (saved: Partial<State>) => { state = { ...state, ...saved }; subs.forEach(f => f()); };
  const log = (l: RunLog) => set(s => ({ ...s, logs: [...s.logs.slice(-199), l] }));
  const router = createInferenceRouter(adapters.inference, rules, () => !!state.online && !state.forceOffline, prompts, log);

  // ---------- derived (all code) ----------
  const named = (): Named[] => (state.plan?.days ?? []).filter(d => d.lat != null && d.lng != null).map(d => ({ name: d.place.replace(/\s*\(.*\)/, ''), lat: d.lat!, lng: d.lng!, altM: d.altM }));
  const facts = () => trackFacts(state.trail, now(), named());
  const checksOf = (pid: string) => state.checks.filter(c => c.personId === pid).sort((a, b) => b.at - a.at);
  const latest = (pid: string) => checksOf(pid)[0] ?? null;
  const lastCheck = (pid: string): LastCheck => { const c = latest(pid); return c ? { at: c.at, scores: c.scores, total: c.total } : null; };
  /** Altitude now: GPS track first (real), else the plan's place for today, else unknown. */
  function altNow(): number | null {
    const f = facts();
    if (f.curAltM != null) return f.curAltM;
    return planToday()?.altM ?? null;
  }
  /** Plan day index for today: from the start date, else the plan day whose place we are at now. */
  function planTodayIndex(): number | null {
    const p = state.plan; if (!p || !p.days.length) return null;
    if (p.startDate) {
      const i = Math.floor((now() - Date.parse(p.startDate + 'T00:00:00')) / (24 * H));
      return i >= 0 && i < p.days.length ? i : null;
    }
    const here = state.pos ?? state.trail[state.trail.length - 1];
    if (!here) return null;
    const name = placeName(here, named(), 2000);
    const i = name ? p.days.findIndex(d => d.place.replace(/\s*\(.*\)/, '') === name) : -1;
    return i >= 0 ? i : null;
  }
  const planToday = (): PlanDay | null => { const i = planTodayIndex(); return i == null ? null : state.plan!.days[i]; };
  const here = () => state.pos ?? state.trail[state.trail.length - 1] ?? null;
  /** Where we are, from GPS: a known place within 2.5 km, else "near X" within 8 km; the plan only when there is no GPS at all. */
  const placeHere = () => { const h = here(); if (!h) return null; /* no fix: never claim a place from the plan */ const n = placeName(h, named()); if (n) return n; const f = placeName(h, named(), 8000); return f ? `near ${f}` : null; };
  /** A GPS fix must be near the trip (<= 50 km from a known trip place) to go into an evacuation message. */
  function usablePos(): Pos | null {
    const pts = named();
    return state.pos && pts.length && nearest(state.pos, pts)[0].distM <= 50_000 ? state.pos : null;
  }
  const isOnline = () => !!state.online && !state.forceOffline;

  // ---------- plan (F1, F3, F14) ----------
  function setPlan(plan: Plan | null) { set(s => ({ ...s, plan, suggestion: null })); queueTrip(); }
  const pickRoute = (name: string) => setPlan(routePlan(name, now(), state.plan?.startDate ?? null));
  function editDay(i: number, patch: Partial<PlanDay>, src: DaySrc = 'manual') {
    // A new place name gets its own position (and altitude, if still empty) from the offline list: never the old place's.
    if (patch.place != null && !('lat' in patch)) {
      const g = lookupPlace(patch.place), d = state.plan!.days[i];
      patch = { ...patch, lat: g?.lat ?? null, lng: g?.lng ?? null, ...(g?.altM != null && d.altM == null && !('altM' in patch) ? { altM: g.altM } : {}) };
    }
    const p = state.plan!; const days = p.days.map((d, k) => k === i ? { ...d, ...patch, src } : d);
    setPlan({ ...p, days, editedAt: now() });
  }
  // ---------- places anywhere in the world (Open-Meteo search + elevation grid) ----------
  const learn = (name: string, altM: number | null, lat: number, lng: number) => {
    learnPlace(name, altM, lat, lng);
    set(s => ({ ...s, places: { ...s.places, [name.replace(/\s*\(.*\)/, '').trim().toLowerCase()]: [altM, lat, lng] } }));
  };
  /** The point a search should be near: the closest earlier place with a position, else the start, else here. */
  function nearFor(i: number | 'start'): { lat: number; lng: number } | null {
    const p = state.plan;
    if (p && i !== 'start') for (let k = i - 1; k >= 0; k--) { const d = p.days[k]; if (d.lat != null && d.lng != null) return { lat: d.lat, lng: d.lng }; }
    const st = p ? lookupPlace(p.start.place) : null;
    if (st?.lat != null && st.lng != null) return { lat: st.lat, lng: st.lng };
    if (p && i === 'start') { const d = p.days.find(x => x.lat != null && x.lng != null); if (d) return { lat: d.lat!, lng: d.lng! }; }
    return state.pos ? { lat: state.pos.lat, lng: state.pos.lng } : null;
  }
  const searchCache = new Map<string, GeoHit[]>();
  /** Matches for a typed name, nearest to the trip first (same-name places elsewhere sort last). [] offline or on error. */
  async function findPlaces(q: string, near: { lat: number; lng: number } | null): Promise<GeoHit[]> {
    const key = q.trim().toLowerCase(); if (key.length < 2 || !adapters.geo || !isOnline()) return [];
    let hits = searchCache.get(key);
    if (!hits) { try { hits = await adapters.geo.search(q.trim(), 'en'); searchCache.set(key, hits); } catch { return []; } }
    return near ? [...hits].sort((a, b) => haversineM(a, near) - haversineM(b, near)) : hits;
  }
  /** The guide picked a match: name, position and altitude together (the altitude stays editable). */
  function pickPlace(i: number | 'start', h: GeoHit) {
    learn(h.name, h.altM, h.lat, h.lng);
    if (i === 'start') { if (state.plan) setStart({ place: h.name, altM: h.altM ?? state.plan.start.altM }); return; }
    const keepRest = /\(rest\)/i.test(state.plan!.days[i].place) ? ' (rest)' : '';
    editDay(i, { place: h.name + keepRest, lat: h.lat, lng: h.lng, ...(h.altM != null ? { altM: h.altM } : {}) }, 'lookup');
  }
  /** A map pin: the position, plus the ground altitude there if the day has none yet (marked "from the map"). */
  async function setDayPosition(i: number, lat: number, lng: number): Promise<number | null> {
    editDay(i, { lat, lng });
    const d = state.plan!.days[i];
    if (d.altM != null || !adapters.geo || !isOnline()) return null;
    try {
      const [alt] = await adapters.geo.elevation([{ lat, lng }]);
      if (alt == null || state.plan?.days[i]?.lat !== lat) return null;
      editDay(i, { altM: alt }, 'map');
      if (d.place.trim()) learn(d.place, alt, lat, lng);
      return alt;
    } catch { return null; }
  }
  /** Days the offline list doesn't know: looked up online (nearest match to the day before), so they get a position and the grid altitude. */
  async function lookUpUnknownDays(days: PlanDay[]): Promise<PlanDay[]> {
    if (!adapters.geo || !isOnline()) return days;
    const out: PlanDay[] = [];
    let near = nearFor(0);
    for (const d of days) {
      let day = d;
      const rest = /\(rest\)/i.test(d.place), prev = out[out.length - 1];
      if (rest && prev && prev.lat != null) day = { ...d, lat: prev.lat, lng: prev.lng, altM: d.altM ?? prev.altM };
      else if (d.lat == null && d.place.trim()) {
        const h = (await findPlaces(d.place.replace(/\s*\(.*\)/, ''), near))[0];
        // a same-name place on another continent is not a trek stop: only accept a match within 300 km of the trip
        if (h && (!near || haversineM(h, near) < 300_000)) { day = { ...d, lat: h.lat, lng: h.lng, altM: h.altM ?? d.altM }; learn(h.name, h.altM, h.lat, h.lng); }
      }
      if (day.lat != null && day.lng != null) near = { lat: day.lat, lng: day.lng };
      out.push(day);
    }
    return out;
  }
  const addRest = (i: number) => { const p = state.plan!; setPlan({ ...p, days: addRestAfter(p.days, i), editedAt: now() }); };
  const delDay = (i: number) => { const p = state.plan!; setPlan({ ...p, days: p.days.filter((_, k) => k !== i), editedAt: now() }); };
  function addDay() {
    const p = state.plan ?? { kind: 'A' as const, route: null, start: { place: 'Start', altM: altNow() ?? 1400 }, days: [], startDate: null, editedAt: now() };
    setPlan({ ...p, days: [...p.days, { place: '', altM: null, src: 'manual' }], editedAt: now() });
  }
  const setStartDate = (d: string | null) => state.plan && setPlan({ ...state.plan, startDate: d, editedAt: now() });
  const setStart = (start: { place: string; altM: number }) => state.plan && setPlan({ ...state.plan, start, editedAt: now() });
  /** AI fill: cloud when there is signal (PREFER_IN_CLOUD), Nano offline. The AI only fills the table; code looks up altitudes. */
  async function fillPlan(text: string, image?: { mime: string; data: string }): Promise<{ ok: boolean; source?: 'device' | 'cloud'; unknown: number; why?: string; n?: number }> {
    // A photo of the itinerary: cloud only (Gemini reads images; Nano here takes text). Same code half after.
    const r = await router.run<{ days: { place: string; rest: boolean; altM: number | null }[] }>(image ? 'planPhoto' : 'planFill', image ? { image } : { text });
    if (r.status !== 'ok' && r.status !== 'draft') return { ok: false, unknown: 0, why: r.status };
    if (!r.data!.days.length) return { ok: false, unknown: 0, why: 'empty' };
    const src = r.source === 'cloud' ? 'ai_cloud' : 'ai_device';
    // Altitudes: the offline gazetteer first; a cloud altitude only for places the gazetteer doesn't know. Nano's numbers are never used.
    const days = await lookUpUnknownDays(daysFromNames(r.data!.days, src));
    const startAlt = state.plan?.start ?? { place: placeHere() ?? 'Start', altM: altNow() ?? 1400 };
    setPlan({ kind: state.plan?.kind ?? 'A', route: null, start: startAlt, days, startDate: state.plan?.startDate ?? null, editedAt: now() });
    return { ok: true, source: r.source, unknown: days.filter(d => d.altM == null).length, n: days.length };
  }
  function applySuggestion(k: number) {
    const sg = state.suggestion, p = state.plan; if (!sg || !p) return;
    const it = sg.items[k]; if (!it) return;
    let days = p.days;
    if (it.action === 'add_rest' && it.day < days.length) days = addRestAfter(days, it.day);
    if (it.action === 'set_alt' && it.altM != null && it.day < days.length) days = days.map((d, i) => i === it.day ? { ...d, altM: it.altM, src: 'ai_cloud' as const } : d);
    const items = sg.items.filter((_, i) => i !== k);
    set(s => ({ ...s, plan: { ...p, days, editedAt: now() }, recheckedAt: now() + 1, suggestion: items.length ? { ...sg, items } : null }));
    queueTrip();
  }
  const dismissSuggestion = () => set(s => ({ ...s, suggestion: null, recheckedAt: now() + 1 }));

  // ---------- people ----------
  function addPerson(p: Pick<Person, 'name' | 'age' | 'lang' | 'meds' | 'notes'> & { device?: Device }) {
    const id = newId();
    set(s => ({ ...s, people: [...s.people, { ...p, device: p.device ?? 'none', id, code: `P${Math.max(0, ...s.people.map(x => parseInt(x.code.slice(1), 10) || 0)) + 1}`, paired: false, nextCheckAt: null }] }));
    queueTrip();
    return id;
  }
  const updatePerson = (id: string, patch: Partial<Person>) => { set(s => ({ ...s, people: s.people.map(p => p.id === id ? { ...p, ...patch } : p) })); queueTrip(); };
  const removePerson = (id: string) => set(s => ({ ...s, people: s.people.filter(p => p.id !== id) }));

  // ---------- check (F2, F4) ----------
  function context(pid: string) { return `${lastCheckText(lastCheck(pid))}; trip: ${factsText(facts())}`; }
  const words = (pid: string, text: string, lang: Lang) => analyzeWords(text, lang, router, rules, context(pid));
  async function finish(personId: string, w: WordsResult, scores: Scores | null, tests: Tests | null, text: string, by: 'group' | 'companion' = 'group', at = now()): Promise<CheckRec> {
    const person = state.people.find(p => p.id === personId)!;
    const last = latest(personId);
    const out = await finishCheck({ scores, codeFlags: w.codeFlags, tests, prev: last ? { total: last.total, ams: last.ams } : null, lang: person.lang, callsSoFar: w.calls, inferredBy: w.source, facts: factsText(facts()) }, router, rules);
    const alt = altNow(), pos = usablePos();
    const okAlts = checksOf(personId).filter(c => c.verdict === 'ok' && c.altM != null).map(c => c.altM!);
    const nightAlts = facts().nights.map(n => n.sleepAltM).reverse();
    const rec: CheckRec = {
      ...out, ...(scores == null && out.verdict === 'go_down' ? { unscored: true } : {}), id: newId(), personId, at, altM: alt, lat: pos?.lat ?? null, lng: pos?.lng ?? null, words: text, tests, by,
      descentAltM: out.verdict === 'go_down' && alt != null ? descentTarget(alt, okAlts, nightAlts.length ? nightAlts : (state.plan ? [state.plan.start.altM, ...state.plan.days.map(d => d.altM ?? 0)] : []), rules) : null,
    };
    const hours = (rules.recheckHours as Record<string, number>)[out.verdict];
    set(s => ({ ...s, checks: [...s.checks, rec], people: s.people.map(p => p.id === personId ? { ...p, nextCheckAt: out.verdict === 'no_higher' && hours ? rec.at + hours * H : null } : p) }));
    queueCheck(rec, person);
    return rec;
  }
  function queueCheck(rec: CheckRec, person: Person) {
    if (state.companion) return; // a companion phone never syncs: its result goes to the group phone by QR
    const tid = state.tripId, code = person.code, name = state.shareNames ? person.name.split(' ')[0] : null;
    const jobs: Job[] = [{ id: rec.id, type: 'check', createdAt: rec.at, path: `trips/${tid}/checks/${rec.id}`, state: 'waiting', tries: 0, data: {
      personCode: code, name, time: rec.at, altM: rec.altM, lat: rec.lat, lng: rec.lng, lls: rec.unscored ? null : { ...rec.scores, total: rec.total },
      tests: rec.tests ? { gait: rec.tests.gait, breathsPerMin: rec.tests.breathsPerMin, spo2: rec.tests.spo2 ?? null } : null,
      redFlags: rec.flags, verdict: rec.verdict, ruleIds: rec.ruleIds, inferredBy: rec.inferredBy, by: rec.by } }];
    if (rec.verdict === 'go_down') {
      const sms = evacSms(rec, person);
      jobs.unshift({ id: 'e' + rec.id, type: 'evac', createdAt: rec.at, path: `trips/${tid}/evac/${rec.id}`, state: 'waiting', tries: 0, data: {
        personCode: code, name, age: state.shareNames ? person.age : null, verdict: rec.verdict, total: rec.unscored ? null : rec.total, redFlags: rec.flags, ruleIds: rec.ruleIds,
        altM: rec.altM, lat: rec.lat, lng: rec.lng, place: placeHere(), createdAt: rec.at, status: 'open', sms } });
    }
    set(s => ({ ...s, jobs: [...s.jobs, ...jobs] }));
    void syncNow();
  }
  const evacSms = (rec: CheckRec, person: Person) => smsEncode({ trip: state.groupCode, person: person.code, verdict: rec.verdict, total: rec.unscored ? null : rec.total, flags: rec.flags, lat: rec.lat, lng: rec.lng, at: rec.at, altM: rec.altM });
  /** Medicine questions are never answered on the device: "ask a doctor" now, a grounded cloud answer later (F9). */
  function askMedicine(text: string, lang: Lang) {
    const id = newId();
    set(s => ({ ...s, jobs: [...s.jobs, { id, type: 'question', createdAt: now(), question: { text, lang }, state: 'waiting', tries: 0 }] }));
    void syncNow();
  }
  const isMedQ = (t: string) => isMedicineQuestion(t, rules);
  const markAnswerRead = (id: string) => set(s => ({ ...s, answers: s.answers.map(a => a.id === id ? { ...a, read: true } : a) }));

  // ---------- companion phones (F10b) ----------
  /** The group phone receives a companion self-check by QR: stored as the person's check; not OK means "check them in person". */
  async function receiveCompanionResult(r: { personId: string; scores: Scores; flags: Flag[]; at: number }) {
    const p = state.people.find(x => x.id === r.personId);
    if (!p) return { ok: false as const, why: 'unknown person (not in this group)' };
    if (state.checks.some(c => c.personId === p.id && c.by === 'companion' && c.at === r.at)) return { ok: false as const, why: 'already received' };
    const w: WordsResult = { codeFlags: r.flags, scores: r.scores, hints: [], source: 'form', followup: null, needForm: false, needTests: false, calls: rules.callBudget.check };
    const rec = await finish(p.id, w, r.scores, null, '(self-check on own phone)', 'companion', r.at);
    set(s => ({ ...s, people: s.people.map(x => x.id === p.id ? { ...x, paired: true, device: 'companion' } : x) }));
    return { ok: true as const, rec };
  }
  const markPaired = (id: string) => updatePerson(id, { paired: true, device: 'companion' });
  function becomeCompanion(c: Companion) {
    set(s => ({ ...fresh(), tripId: c.tripId, companion: c, plan: s.plan, deviceStatus: s.deviceStatus,
      people: [{ id: c.personId, code: 'ME', name: c.name, age: null, lang: c.lang, meds: '', notes: '', device: 'this', paired: true, nextCheckAt: null }] }));
  }
  const leaveCompanion = () => set(() => fresh());

  // ---------- going down (F6, F12, F13) ----------
  function startDescent(personId: string) {
    const c = latest(personId), f = facts();
    const start = altNow() ?? c?.altM ?? 0;
    const target = c?.descentAltM ?? descentTarget(start, [], f.nights.map(n => n.sleepAltM).reverse(), rules);
    const d = descentInfo(state.trail, target, named());
    // "where they last slept well": the night spent at about the target altitude, named from the offline gazetteer
    const night = [...state.trail].reverse().find(q => q.alt != null && Math.abs(q.alt - target) <= 30 && (new Date(q.t).getHours() >= 22 || new Date(q.t).getHours() < 5));
    const sleptAt = night ? placeName(night, named()) : null;
    set(s => ({ ...s, descent: { personId, startedAt: now(), startAltM: start, targetAltM: target, targetName: sleptAt ?? d?.name ?? null, sleptThere: !!sleptAt, reach: d ? { name: d.name, lat: d.lat, lng: d.lng } : null, etaMin: d?.estDownMin && d.estDownMin >= 10 ? d.estDownMin : null, nextAt: now() + 30 * MIN, rechecks: [] } }));
  }
  function descentRecheck(how: 'better' | 'same' | 'worse') {
    const d = state.descent; if (!d) return;
    set(s => ({ ...s, descent: { ...d, nextAt: now() + 30 * MIN, rechecks: [...d.rechecks, { at: now(), how }] } }));
    addEvent({ type: 'symptom', detail: `30-min re-check during descent: ${how}`, source: 'code' });
  }
  const endDescent = () => set(s => ({ ...s, descent: null, descentEndedAt: now() }));
  const descentProgress = () => {
    const d = state.descent; if (!d) return null;
    const cur = facts().curAltM ?? d.startAltM;
    const need = Math.max(1, d.startAltM - d.targetAltM), done = Math.max(0, d.startAltM - cur);
    return { cur, done, need, pct: Math.min(100, Math.round(100 * done / need)), arrived: cur <= d.targetAltM };
  };
  // oxygen
  const setCylinders = (cylinders: Oxygen['cylinders']) => set(s => ({ ...s, oxygen: { ...s.oxygen, cylinders } }));
  const setFlow = (flowLpm: number | null) => set(s => ({ ...s, oxygen: { ...s.oxygen, flowLpm } }));
  function startCylinder(i: number) {
    const c = state.oxygen.cylinders[i]; if (!c) return;
    set(s => ({ ...s, oxygen: { ...s.oxygen, inUse: i, since: now(), reads: [...s.oxygen.reads, { cyl: i, at: now(), gaugeBar: c.startBar, tempC: tempCurrent() ?? 15 }] } }));
    addEvent({ type: 'oxygen', detail: `Cylinder ${i + 1} started${state.oxygen.flowLpm ? ` at ${state.oxygen.flowLpm} L/min (as set by the guide)` : ''}`, source: 'code' });
  }
  const logGauge = (r: Omit<GaugeRead, 'cyl' | 'at'>) => state.oxygen.inUse != null && set(s => ({ ...s, oxygen: { ...s.oxygen, reads: [...s.oxygen.reads, { ...r, cyl: s.oxygen.inUse!, at: now() }] } }));
  const oxy = () => oxygenPlan(state.oxygen, now());
  // incident log
  function addEvent(e: Omit<IncidentEvent, 'id' | 'at' | 'personId'> & { at?: number }) {
    const ev: IncidentEvent = { id: newId(), at: e.at ?? now(), personId: state.descent?.personId ?? null, type: e.type, detail: e.detail.slice(0, 200), source: e.source };
    set(s => ({ ...s, events: [...s.events, ev] }));
    // Medicine entries stay on the phone (followers never see medicines).
    if (ev.type !== 'medicine' && ev.type !== 'note' && !state.companion)
      set(s => ({ ...s, jobs: [...s.jobs, { id: ev.id, type: 'event', createdAt: ev.at, path: `trips/${s.tripId}/events/${ev.id}`, state: 'waiting', tries: 0, data: { at: ev.at, type: ev.type, detail: ev.detail, personCode: s.people.find(p => p.id === ev.personId)?.code ?? null } }] }));
    void syncNow();
  }
  /** Voice/typed incident note -> events with Nano (ONLY_ON_DEVICE). Code removes any number that was not said (0 invented doses). */
  async function incidentNote(text: string): Promise<{ n: number; source: Source }> {
    const r = await router.run<{ events: { type: IncidentEvent['type']; detail: string; minutesAgo: number | null }[] }>('incident', { text });
    if (r.status !== 'ok' || !r.data!.events.length) { addEvent({ type: 'note', detail: text.slice(0, 200), source: 'form' }); return { n: 1, source: 'form' }; }
    const said = new Set(spokenNumbers(text));
    for (const e of r.data!.events) {
      const detail = e.detail.replace(/\d+(?:[.,]\d+)?/g, m => (said.has(m) ? m : '?'));
      // A time shift only when they actually said when ("20 min ago", "an hour ago", "hace…"); otherwise it happened now.
      const ago = TIME_SAID.test(text) ? Math.min(e.minutesAgo ?? 0, 720) : 0;
      addEvent({ type: e.type, detail, source: r.source ?? 'device', at: now() - ago * MIN });
    }
    return { n: r.data!.events.length, source: r.source ?? 'device' };
  }
  /** Facts for the handover card and the incident report, assembled by CODE from the records. */
  function incidentFacts(pid: string, withMeds: boolean): string[] {
    const p = state.people.find(x => x.id === pid);
    const t = (x: number) => new Date(x).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const f = facts(), lines: string[] = [];
    if (p) lines.push(`Person ${withMeds ? `${p.name}, ` : ''}code ${p.code}${p.age && (withMeds || state.shareNames) ? `, age ${p.age}` : ''}.`);
    if (f.nights.length) lines.push(`Slept at: ${f.nights.slice(-3).map(n => `${n.sleepAltM} m`).join(', ')}; now ${f.curAltM ?? '?'} m${f.gainTodayM != null ? ` (${f.gainTodayM >= 0 ? '+' : ''}${f.gainTodayM} m since last night)` : ''}.`);
    for (const c of checksOf(pid).reverse()) lines.push(`${t(c.at)} check: ${c.unscored ? 'not scored (a red flag stopped the check)' : `Lake Louise ${c.total}/12`}${c.tests?.gait ? `, heel-to-toe ${c.tests.gait}` : ''}${c.flags.length ? `, red flags ${c.flags.join('+')}` : ''} -> ${c.verdict} (${c.ruleIds.join(', ')}).`);
    if (state.descent?.personId === pid) lines.push(`${t(state.descent.startedAt)} descent started from ${state.descent.startAltM} m toward ${state.descent.targetAltM} m.`);
    for (const e of state.events.filter(e => e.personId === pid && (withMeds || (e.type !== 'medicine' && e.type !== 'note')))) lines.push(`${t(e.at)} ${e.type}: ${e.detail}.`);
    if (withMeds && p?.meds) lines.push(`Own medicines (from the person's list): ${p.meds}.`);
    const o = oxy(); if (state.oxygen.inUse != null && o) lines.push(`Oxygen: cylinder ${state.oxygen.inUse + 1} since ${t(state.oxygen.since!)}, set ${o.setLpm} L/min, about ${Math.round(o.totalMin / 60)} h left (estimate).`);
    return lines;
  }
  /** Handover card for the clinic / helicopter crew: Nano writes sentences from code facts (ONLY_ON_DEVICE), template otherwise. */
  async function handover(pid: string, lang: Lang): Promise<{ title: string; body: string; facts: string[]; source: Source }> {
    const f = incidentFacts(pid, true);
    const r = await router.run<{ title: string; body: string }>('handover', { text: f.join('\n'), vars: { lang: LANG_NAME[lang] } });
    if (r.status === 'ok') return { ...r.data!, facts: f, source: r.source ?? 'device' };
    return { title: 'Handover', body: f.join(' '), facts: f, source: 'template' };
  }

  // ---------- signal + outbox (F8) ----------
  let chain: Promise<void> = Promise.resolve();
  const syncNow = () => (chain = chain.then(pass, pass));
  const connectivity = { check: async () => !state.forceOffline && await adapters.connectivity.check() };
  async function pass() {
    if (state.companion) { set(s => ({ ...s, online: s.forceOffline ? false : s.online })); return; }
    // Signal first, so the router knows it may use the cloud during this same pass (queued medicine questions).
    const online = await connectivity.check();
    if (online !== state.online) set(s => ({ ...s, online }));
    if (!online) return;
    const before = state.jobs;
    const r = await flush(before, { sync: adapters.sync, connectivity: { check: async () => true }, router, prio: rules.outboxPriority, now });
    set(s => {
      // keep jobs added or replaced during the pass (re-queued trip, names stripped): only the flushed objects take the result
      const merged = s.jobs.map(j => before.includes(j) ? r.jobs.find(x => x.id === j.id) ?? j : j);
      // "data worked here": the latest breadcrumb becomes a measured signal spot
      const trail = r.online && s.trail.length ? s.trail.map((p, i) => i === s.trail.length - 1 ? { ...p, data: true } : p) : s.trail;
      return { ...s, online: r.online, trail, jobs: merged.filter(j => j.state !== 'sent' || now() - (j.sentAt ?? 0) < 24 * H),
        answers: [...s.answers, ...r.answers.map(a => ({ ...a, read: false }))], lastSync: r.online ? now() : s.lastSync,
        lastSyncPlace: r.online ? placeHere() : s.lastSyncPlace };
    });
    if (r.online) await afterSync();
  }
  /** Automatic on signal (PRODUCT.md §6.18): heartbeat, weather, plan re-check, follower summaries, trip review, report draft. */
  let busy = false, lastBeat = 0;
  async function afterSync() {
    if (busy) return; busy = true;
    try {
      const pos = usablePos();
      if (now() - lastBeat > 5 * MIN && (lastBeat = now())) await safePut(`trips/${state.tripId}`, { lastSeen: { at: now(), place: placeHere(), altM: altNow(), lat: pos?.lat ?? null, lng: pos?.lng ?? null, lowC: tempNow(), lowAt: state.weather?.savedAt ?? null },
        oxygen: state.oxygen.inUse != null ? { inUse: true, minutesLeft: Math.round(oxy()?.totalMin ?? 0), at: now() } : null,
        descent: state.descent ? { personCode: state.people.find(p => p.id === state.descent!.personId)?.code, startedAt: state.descent.startedAt, targetAltM: state.descent.targetAltM, targetName: state.descent.targetName } : null });
      await refreshWeather();
      await readFollowers();
      await recheckPlan();
      await writeSummaries();
      await writeReviews();
      await draftReport();
    } finally { busy = false; }
  }
  async function safePut(path: string, data: object) { try { await adapters.sync.put(path, { ...data, updatedAt: now() }); return true; } catch { return false; } }
  function queueTrip() {
    if (state.companion) return;
    const p = state.plan, s = state;
    const expected = p?.startDate ? p.days.map((d, i) => ({ day: i, date: new Date(Date.parse(p.startDate + 'T00:00:00') + i * 24 * H).toISOString().slice(0, 10), place: d.place, altM: d.altM })) : [];
    const job: Job = { id: 'trip', type: 'trip', createdAt: now(), path: `trips/${s.tripId}`, state: 'waiting', tries: 0, data: {
      routeName: p?.route ?? (p ? 'Own plan' : null), kind: p?.kind ?? null, startDate: p?.startDate ?? null, groupCode: s.groupCode, expected,
      people: s.people.map(x => ({ code: x.code, name: s.shareNames ? x.name.split(' ')[0] : null, age: s.shareNames ? x.age : null })) } };
    set(st => ({ ...st, jobs: [...st.jobs.filter(j => j.id !== 'trip'), job] }));
    void syncNow();
  }
  async function readFollowers() {
    try {
      const list = await adapters.sync.list(`trips/${state.tripId}/followers`);
      set(s => ({ ...s, followers: list.map(f => ({ id: String(f.id), role: (f.role as Follower['role']) ?? 'family', lang: (f.lang as Lang) ?? 'en', at: Number(f.at) || 0 })) }));
    } catch { /* keep the last list */ }
  }
  /** Every planned place with a position (+ where we are), deduped: the forecast covers the whole trip, not only tonight. */
  function weatherPlaces() {
    const seen = new Set<string>(), pts: { name: string; lat: number; lng: number; altM: number | null }[] = [];
    for (const p of named()) { const k = p.name.replace(/\s*\(.*\)/, '').toLowerCase(); if (!seen.has(k)) { seen.add(k); pts.push({ ...p, name: p.name.replace(/\s*\(.*\)/, '') }); } }
    const h = here(), hn = placeHere();
    if (h && (!hn || !seen.has(hn.toLowerCase()))) pts.push({ name: hn ?? 'Here', lat: h.lat, lng: h.lng, altM: altNow() });
    return pts.slice(0, 30);
  }
  /** On signal: a new forecast every 3 h, and at once when the plan's places change. Simulated cold stays until real time. */
  async function refreshWeather(force = false) {
    const w = state.weather, pts = weatherPlaces();
    if (!pts.length || w?.source === 'sim') return;
    if (!force && w && now() - w.savedAt < REFRESH_MS && w.key === placesKey(pts)) return;
    const fresh = await fetchForecast(pts, now());
    if (fresh) set(s => ({ ...s, weather: mergeForecast(s.weather, fresh) }));
  }
  /** F14: automatic plan re-check on signal (cloud agent + Maps grounding). Suggestions only: Apply needs a tap. */
  async function recheckPlan() {
    const p = state.plan;
    if (!p || !p.days.length || p.editedAt <= state.recheckedAt) return;
    const w = planWarnings(p.days, p.start.altM, rules);
    const amber = state.people.filter(x => latest(x.id)?.verdict && latest(x.id)!.verdict !== 'ok').map(x => x.code);
    const text = [`start ${p.start.place} ${p.start.altM} m`, ...p.days.map((d, i) => `day ${i}: ${d.place} ${d.altM ?? 'unknown'} m${d.visit ? ' (day visit)' : ''}${w[i] ? ` [code warning ${w[i]!.rule}]` : ''}`),
      `today index ${planTodayIndex() ?? 'unknown'}`, `not OK today: ${amber.join(', ') || 'none'}`, `track: ${factsText(facts())}`].join('\n');
    const r = await router.run<{ note: string; suggestions: Suggestion['items'] }>('recheck', { text });
    set(s => ({ ...s, recheckedAt: now() }));
    if (r.status !== 'ok') return;
    // Code validation: day in range, altitude only for days without one, rest only where the code also sees a problem or someone is not OK.
    const items = r.data!.suggestions.filter(x => x.day >= 0 && x.day < p.days.length && (x.action === 'add_rest' ? true : x.altM != null && x.altM > 0 && p.days[x.day].altM == null)).slice(0, 3);
    // No concrete, code-validated change: show nothing (an AI "looks fine" note must never contradict the code's rule warnings).
    if (!items.length) { set(s => ({ ...s, suggestion: null })); return; }
    set(s => ({ ...s, suggestion: { at: now(), note: r.data!.note, items, source: 'cloud' } }));
  }
  /** Follower summaries in each follower's language, from code-assembled facts (codes, scores, places). One call per language per update. */
  async function writeSummaries() {
    const langs = [...new Set(state.followers.map(f => f.lang))];
    const lastChange = Math.max(0, ...state.checks.map(c => c.at), ...state.events.map(e => e.at), state.descent?.startedAt ?? 0);
    for (const lang of langs) {
      if ((state.summaries[lang] ?? 0) >= lastChange || !lastChange) continue;
      const lines = state.people.map(p => { const c = latest(p.id); return `${state.shareNames ? p.name.split(' ')[0] : p.code}: ${c ? `${c.unscored ? 'red flag (not scored)' : `score ${c.total}/12`}, result "${VERDICT_WORDS[c.verdict]}" at ${hhmmLocal(c.at)}, ${c.altM ?? '?'} m` : 'no check yet'}`; });
      lines.push('times are the group\'s local time');
      if (!state.descent) lines.push('going down: not started');
      if (state.descent) lines.push(`${(() => { const p = state.people.find(x => x.id === state.descent!.personId); return p ? (state.shareNames ? p.name.split(' ')[0] : p.code) : 'one person'; })()} is going down with a companion since ${hhmmLocal(state.descent.startedAt)} toward ${state.descent.targetName ?? state.descent.targetAltM + ' m'}${state.oxygen.inUse != null ? ', on oxygen' : ''}`);
      lines.push(`last place ${placeHere() ?? 'unknown'}`);
      const who = state.followers.find(f => f.lang === lang)?.role === 'agency' ? 'the trekking agency office' : 'the family at home';
      const r = await router.run<{ text: string }>('summary', { text: lines.join('\n'), vars: { lang: LANG_NAME[lang], who } });
      if (r.status === 'ok' && await safePut(`trips/${state.tripId}/summaries/${lang}`, { text: r.data!.text, at: now(), lang })) set(s => ({ ...s, summaries: { ...s.summaries, [lang]: now() } }));
    }
  }
  /** Trip review per person with >= 3 checks (insight only; never changes a verdict). */
  async function writeReviews() {
    for (const p of state.people) {
      const cs = checksOf(p.id).reverse();
      if (cs.length < 3 || state.reviews[p.id]?.n === cs.length) continue;
      const text = cs.map(c => `${new Date(c.at).toISOString().slice(5, 16)}Z ${c.altM ?? '?'} m ${c.unscored ? 'red flag, not scored' : `score ${c.total}`} ${c.verdict} ${c.ruleIds.join(',')}`).join('\n') + `\ntrack: ${factsText(facts())}`;
      const r = await router.run<{ text: string }>('review', { text, vars: { lang: 'English' } });
      if (r.status !== 'ok') continue;
      set(s => ({ ...s, reviews: { ...s.reviews, [p.id]: { text: r.data!.text, at: now(), n: cs.length } } }));
      await safePut(`trips/${state.tripId}/reviews/${p.code}`, { text: r.data!.text, basedOnChecks: cs.length, scores: cs.map(c => ({ at: c.at, total: c.unscored ? null : c.total, altM: c.altM })), createdAt: now() });
    }
  }
  /** Incident report: drafted automatically when an evacuation request has synced; the agency approves it on the web. */
  async function draftReport() {
    const evac = state.checks.find(c => c.verdict === 'go_down' && state.jobs.find(j => j.id === 'e' + c.id)?.state === 'sent');
    if (!evac || state.report) return;
    const lines = incidentFacts(evac.personId, false);
    const r = await router.run<{ summary: string; lines: string[] }>('report', { text: lines.join('\n') });
    const doc = r.status === 'ok' ? { summary: r.data!.summary, lines: r.data!.lines, source: 'cloud' } : { summary: 'Draft from the phone records (no AI).', lines, source: 'code' };
    if (await safePut(`trips/${state.tripId}/report/current`, { ...doc, status: 'draft', createdAt: now(), personCode: state.people.find(p => p.id === evac.personId)?.code })) set(s => ({ ...s, report: { status: 'draft', at: now() } }));
  }

  // ---------- GPS + weather ----------
  /** Battery-light breadcrumbs: a point every 25 m or 2 min; signal level is logged by the platform when it can read it. */
  /** replay = the demo's synthetic walk (points seconds apart): skips the glitch filter. Real GPS never does. */
  function recordPosition(p: Pos, sig: number | null = null, replay = false) {
    const prev = state.trail[state.trail.length - 1];
    // A fix that implies > 300 km/h from a recent (< 30 min) point is a GPS glitch: never part of the track.
    // Older points are not compared, so a stale fix from home (or a flight) can't lock the track out for a day.
    if (!replay && prev && p.at - prev.t < 30 * MIN && haversineM(prev, p) / Math.max(1, (p.at - prev.t) / 1000) > 83) return false;
    set(s => {
      const last = s.trail[s.trail.length - 1];
      const pt: TrackPt = { lat: p.lat, lng: p.lng, alt: p.alt, t: p.at, sig, data: false };
      const far = !last || Math.hypot((p.lat - last.lat) * 111_000, (p.lng - last.lng) * 111_000 * Math.cos(p.lat * Math.PI / 180)) >= 25;
      return { ...s, pos: p, trail: far || p.at - last.t >= 120_000 ? [...s.trail, pt].slice(-20_000) : s.trail };
    });
    // Tonight's place has no altitude in the plan (typed without one, unknown offline): the measured sleeping altitude fills it.
    const i = planTodayIndex();
    if (i != null && state.plan!.days[i].altM == null) { const f = facts(); if (f.arrivedAt && f.curAltM != null) editDay(i, { altM: f.curAltM }, 'gps'); }
    return true;
  }
  const dateOf = (t: number) => new Date(t).toLocaleDateString('en-CA'); // YYYY-MM-DD, local
  /** Tonight's forecast night where we are (or tonight's planned place), with its earlier value if it changed. */
  function tonightWx(): (Night & { savedAt: number; stale: boolean; sim: boolean }) | null {
    const w = state.weather; if (!w) return null;
    const n = nightAt(w, placeHere() ?? planToday()?.place, dateOf(now()));
    return n ? { ...n, savedAt: w.savedAt, stale: now() - w.savedAt > STALE_MS, sim: w.source === 'sim' } : null;
  }
  /** Tonight's low (°C): cold tips, the giraffe's cold mood. Always the newest forecast. */
  const tempNow = (): number | null => tonightWx()?.lowC ?? null;
  /** Temperature now (fresh forecast only), for the oxygen gauge's cold correction; else tonight's low as the cautious side. */
  function tempCurrent(): number | null {
    const w = state.weather, name = (placeHere() ?? planToday()?.place)?.replace(/\s*\(.*\)/, '').toLowerCase();
    const c = w && now() - w.savedAt < NOW_FRESH_MS ? w.now?.find(x => x.place.toLowerCase() === name) : null;
    return c?.tempC ?? tempNow();
  }
  /** The forecast night for a planned day (index) at its date, or null. */
  function dayWx(i: number): Night | null {
    const p = state.plan; if (!p?.startDate || !p.days[i]) return null;
    const d = new Date(p.startDate + 'T12:00:00'); d.setDate(d.getDate() + i);
    return nightAt(state.weather, p.days[i].place, d.toLocaleDateString('en-CA'));
  }

  async function checkDevice() { const d = await adapters.inference.onDeviceStatus(); set(s => ({ ...s, deviceStatus: d })); return d; }
  const setForceOffline = (v: boolean) => { set(s => ({ ...s, forceOffline: v, online: v ? false : s.online })); void syncNow(); };
  /** Turning names off also strips them from everything still waiting in the outbox (already-sent data can't be recalled). */
  const setShareNames = (v: boolean) => {
    set(s => ({ ...s, shareNames: v, jobs: v ? s.jobs : s.jobs.map(j => j.state === 'sent' || !j.data ? j : { ...j, data: { ...j.data, ...('name' in j.data ? { name: null } : {}), ...('age' in j.data ? { age: null } : {}) } }) }));
    queueTrip();
  };
  const snooze = (key: string, min = rules.reminders.snoozeMin) => set(s => ({ ...s, snoozed: { ...s.snoozed, [key]: now() + min * MIN } }));
  const counts = () => {
    const l = state.logs.filter(x => x.source);
    return { device: l.filter(x => x.source === 'device').length, cloud: l.filter(x => x.source === 'cloud').length };
  };
  const reset = () => set(() => fresh());
  const replace = (f: (s: State) => State) => set(f);

  return {
    tonightWx, tempCurrent, dayWx, refreshWeather,
    findPlaces, pickPlace, setDayPosition, nearFor,
    get, subscribe, rules, router, adapters, now, isOnline, facts, named, help: () => HELP, checksOf, latest, lastCheck, altNow, planToday, planTodayIndex, placeHere, usablePos, tempNow,
    setPlan, pickRoute, editDay, addRest, delDay, addDay, setStartDate, setStart, fillPlan, applySuggestion, dismissSuggestion,
    addPerson, updatePerson, removePerson, words, finish, askMedicine, isMedQ, markAnswerRead, evacSms,
    receiveCompanionResult, markPaired, becomeCompanion, leaveCompanion,
    startDescent, descentRecheck, endDescent, descentProgress, setCylinders, setFlow, startCylinder, logGauge, oxy, addEvent, incidentNote, incidentFacts, handover,
    syncNow, syncTrip: queueTrip, queueCheck, recordPosition, checkDevice, setForceOffline, setShareNames, snooze, counts, reset, replace, adopt,
  };
}
export type App = ReturnType<typeof createApp>;
