// App controller: state + the actions of the one loop (Setup -> Today -> Check -> Result -> Today).
// Names, medicines, notes, words and the GPS trail live ONLY in this device's storage; the outbox sends codes and scores.
import defaults from '../../../shared/rules/defaults.json';
import { addTrailPoint, descentTarget, nearest, isMedicineQuestion, smsEncode, type Pt, type Rules, type Scores, type Tests, type Verdict } from '../domain/engine';
import type { Lang } from '../domain/templates';
import type { Adapters } from '../ports';
import { analyzeWords, finishCheck, type CheckOutcome, type WordsResult } from './check';
import { createInferenceRouter, type RunLog } from './inferenceRouter';
import { flush, type Answer, type Job } from './outbox';
import { buildPack, type Pack } from './pack';

export type Person = { id: string; code: string; name: string; age: number | null; lang: Lang; meds: string; notes: string; nextCheckAt: number | null };
export type CheckRec = CheckOutcome & { id: string; personId: string; at: number; dayIndex: number; altM: number; lat: number | null; lng: number | null; words: string; tests: Tests | null; descentAltM: number | null };
export type Trip = { id: string; pack: Pack; startDate: string; dayOffset: number; contact: { type: 'agency' | 'family' | 'friend'; label: string }; createdAt: number };
export type Pos = { lat: number; lng: number; alt: number | null; acc: number; at: number };
export type State = {
  trip: Trip | null; people: Person[]; checks: CheckRec[]; trail: Pt[]; jobs: Job[]; answers: Answer[];
  pending: { id: string; question: string; at: number }[]; signalSpots: { lat: number; lng: number; at: number }[];
  logs: RunLog[]; online: boolean | null; deviceStatus: string; pos: Pos | null; lastSync: number | null;
};
const EMPTY: State = { trip: null, people: [], checks: [], trail: [], jobs: [], answers: [], pending: [], signalSpots: [], logs: [], online: null, deviceStatus: 'unknown', pos: null, lastSync: null };

const hex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('').slice(0, n);
export const newId = () => hex(16);
export const newTripId = () => `t-${hex(20)}`;
const DAY = 86_400_000;

export function createApp(adapters: Adapters, rules: Rules = defaults, prompts?: Record<string, string>, now = () => Date.now()) {
  let state: State = { ...EMPTY, ...(adapters.storage.load<Partial<State>>('state') ?? {}), online: null, logs: [] };
  const subs = new Set<() => void>();
  const get = () => state;
  const set = (f: (s: State) => State) => {
    state = f(state);
    const { logs, online, ...keep } = state; // logs and online are per session
    adapters.storage.save('state', keep);
    subs.forEach(s => s());
  };
  const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

  const router = createInferenceRouter(adapters.inference, rules, () => !!state.online, prompts,
    l => set(s => ({ ...s, logs: [...s.logs.slice(-199), l] })));

  // ---- derived ----
  function dayIndex(s = state): number {
    if (!s.trip) return 0;
    const start = Date.parse(s.trip.startDate + 'T00:00:00');
    const i = Math.floor((now() - start) / DAY) + s.trip.dayOffset;
    return Math.max(0, Math.min(s.trip.pack.days.length - 1, i));
  }
  const today = () => state.trip?.pack.days[dayIndex()] ?? null;
  const checksOf = (pid: string) => state.checks.filter(c => c.personId === pid).sort((a, b) => b.at - a.at);
  const latest = (pid: string) => checksOf(pid)[0] ?? null;
  /** GPS only when it is near the trek (<= 50 km from a pack place): a fix at home or a bad fix must never go into an evacuation message. */
  function usablePos(s = state): Pos | null {
    const pts = s.trip?.pack.days.filter(d => d.lat != null).map(d => ({ lat: d.lat!, lng: d.lng! })) ?? [];
    return s.pos && pts.length && nearest(s.pos, pts)[0].distM <= 50_000 ? s.pos : null;
  }

  // ---- setup ----
  async function makePack(itineraryText: string) { return buildPack(itineraryText, router, rules, now()); }
  function createTrip(pack: Pack, people: Omit<Person, 'id' | 'code' | 'nextCheckAt'>[], contact: Trip['contact'], startDate: string) {
    const trip: Trip = { id: newTripId(), pack, startDate, dayOffset: 0, contact, createdAt: now() };
    const ps = people.map((p, i) => ({ ...p, id: newId(), code: `P${i + 1}`, nextCheckAt: null }));
    set(s => ({ ...EMPTY, online: s.online, deviceStatus: s.deviceStatus, pos: s.pos, trip, people: ps,
      jobs: [{ id: newId(), type: 'trip', createdAt: now(), path: `trips/${trip.id}`, data: { routeName: pack.routeName, startDate, packVersion: 1, people: ps.length }, state: 'waiting', tries: 0 }] }));
    return trip;
  }
  function addPerson(p: Omit<Person, 'id' | 'code' | 'nextCheckAt'>) {
    set(s => ({ ...s, people: [...s.people, { ...p, id: newId(), code: `P${s.people.length + 1}`, nextCheckAt: null }] }));
  }
  const shiftDay = (d: number) => set(s => s.trip ? { ...s, trip: { ...s.trip, dayOffset: s.trip.dayOffset + d } } : s);

  // ---- check ----
  const words = (text: string, lang: Lang) => analyzeWords(text, lang, router, rules);
  async function finish(personId: string, w: WordsResult, scores: Scores | null, tests: Tests | null, text: string): Promise<CheckRec> {
    const person = state.people.find(p => p.id === personId)!;
    const last = latest(personId);
    const out = await finishCheck({ scores, codeFlags: w.codeFlags, tests, prev: last ? { total: last.total, ams: last.ams } : null, lang: person.lang, callsSoFar: w.calls, inferredBy: w.source }, router, rules);
    const day = today()!, pos = usablePos();
    const okAlts = checksOf(personId).filter(c => c.verdict === 'ok').map(c => c.altM);
    const rec: CheckRec = {
      ...out, id: newId(), personId, at: now(), dayIndex: dayIndex(), altM: day.sleepAltM, lat: pos?.lat ?? day.lat, lng: pos?.lng ?? day.lng, words: text, tests,
      descentAltM: out.verdict === 'go_down' ? descentTarget(day.sleepAltM, okAlts, state.trip!.pack.days.slice(0, dayIndex() + 1).map(d => d.sleepAltM), rules) : null,
    };
    const hours = (rules.recheckHours as Record<string, number>)[out.verdict];
    const tid = state.trip!.id, code = person.code;
    const jobs: Job[] = [{ id: rec.id, type: 'check', createdAt: rec.at, path: `trips/${tid}/checks/${rec.id}`, state: 'waiting', tries: 0, data: {
      personCode: code, time: rec.at, altM: rec.altM, lat: rec.lat, lng: rec.lng, lls: { ...out.scores, total: out.total }, tests: tests ? { gait: tests.gait, breathsPerMin: tests.breathsPerMin, spo2: tests.spo2 ?? null } : null,
      redFlags: out.flags, verdict: out.verdict, ruleIds: out.ruleIds, inferredBy: out.inferredBy } }];
    if (out.verdict === 'go_down') {
      const sms = smsEncode({ trip: tid, person: code, verdict: out.verdict, total: out.total, flags: out.flags, lat: rec.lat ?? 0, lng: rec.lng ?? 0, at: rec.at });
      jobs.unshift({ id: 'e' + rec.id, type: 'evac', createdAt: rec.at, path: `trips/${tid}/evac/${rec.id}`, state: 'waiting', tries: 0, data: {
        personCode: code, verdict: out.verdict, total: out.total, redFlags: out.flags, lat: rec.lat, lng: rec.lng, createdAt: rec.at, status: 'open', sms } });
    }
    set(s => ({ ...s, checks: [...s.checks, rec], jobs: [...s.jobs, ...jobs],
      people: s.people.map(p => p.id === personId ? { ...p, nextCheckAt: hours ? rec.at + hours * 3_600_000 : null } : p) }));
    void syncNow();
    return rec;
  }

  // ---- questions (F9) ----
  function packFacts(): string {
    const t = state.trip; if (!t) return '';
    const i = dayIndex();
    const days = t.pack.days.map(d => `day ${d.day}${d.day === i ? ' (today)' : ''}: sleep ${d.place} ${d.sleepAltM} m, highest ${d.maxAltM} m`).join('\n');
    const places = t.pack.places.map(p => `${p.type}: ${p.name}${p.altM ? ` ${p.altM} m` : ''}, ${p.note}`).join('\n');
    return `${days}\n${places}`.slice(0, rules.tokenBudget * 3); // stays inside the measured token budget
  }
  async function ask(text: string, lang: Lang): Promise<{ kind: 'medq' | 'answer' | 'none'; text: string; source?: 'device' | 'cloud' }> {
    if (isMedicineQuestion(text, rules)) {
      const id = newId();
      set(s => ({ ...s, pending: [...s.pending, { id, question: text, at: now() }], jobs: [...s.jobs, { id, type: 'question', createdAt: now(), question: { text, lang }, state: 'waiting', tries: 0 }] }));
      void syncNow();
      return { kind: 'medq', text: lang === 'es' ? 'Pregunta a un médico o a tu guía ahora. Lo revisaremos con Gemini en la nube cuando haya señal.' : "Ask a doctor or your guide now. We'll check this with cloud Gemini when there's signal." };
    }
    const r = await router.run<{ answer: string; fromPack: boolean }>('ask', { text, vars: { lang: lang === 'es' ? 'Spanish' : 'English', facts: packFacts() } });
    return r.status === 'ok' ? { kind: 'answer', text: r.data!.answer, source: r.source } : { kind: 'none', text: 'Not available right now (no on-device model and no signal).' };
  }

  // ---- outbox + signal ----
  // Passes run one after another (a call during a pass waits for it, then runs its own pass).
  let chain: Promise<void> = Promise.resolve();
  const syncNow = () => (chain = chain.then(pass, pass));
  async function pass() {
    const r = await flush(state.jobs, { sync: adapters.sync, connectivity: adapters.connectivity, router, prio: rules.outboxPriority, now });
    set(s => {
      const sentIds = new Set(r.jobs.filter(j => j.state === 'sent').map(j => j.id));
      const merged = s.jobs.map(j => r.jobs.find(x => x.id === j.id) ?? j); // keep jobs added during the pass
      const up = usablePos(s), spot = r.sent && up ? [{ lat: up.lat, lng: up.lng, at: now() }] : [];
      return { ...s, online: r.online, jobs: merged.filter(j => j.state !== 'sent' || now() - (j.sentAt ?? 0) < DAY), answers: [...s.answers, ...r.answers],
        pending: s.pending.filter(p => !sentIds.has(p.id)), signalSpots: [...s.signalSpots, ...spot].slice(-50), lastSync: r.sent ? now() : s.lastSync };
    });
  }
  async function checkDevice() { const d = await adapters.inference.onDeviceStatus(); set(s => ({ ...s, deviceStatus: d })); return d; }
  function recordPosition(p: Pos) { set(s => ({ ...s, pos: p, trail: addTrailPoint(s.trail, { lat: p.lat, lng: p.lng, alt: p.alt, t: p.at }) })); }

  const counts = () => {
    const l = state.logs.filter(x => x.source);
    return { device: l.filter(x => x.source === 'device').length, cloud: l.filter(x => x.source === 'cloud').length };
  };
  const verdictsToday = (): Verdict[] => state.people.map(p => latest(p.id)).filter((c): c is CheckRec => !!c && c.dayIndex === dayIndex()).map(c => c.verdict);
  const reset = () => set(() => ({ ...EMPTY }));

  return { usablePos, get, set, subscribe, rules, router, adapters, dayIndex, today, checksOf, latest, makePack, createTrip, addPerson, shiftDay, words, finish, ask, syncNow, checkDevice, recordPosition, counts, verdictsToday, reset, packFacts };
}
export type App = ReturnType<typeof createApp>;
