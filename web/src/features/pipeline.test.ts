// Pipeline guarantees (PRODUCT.md §6.3, §7 set F): call budget, privacy guard, red flags never wait for AI,
// pack agent <= 3 rounds, outbox priority, medicine questions never on the device.
import { describe, expect, it } from 'vitest';
import defaults from '../../../shared/rules/defaults.json';
import { FakeConnectivity, FakeInference, MemoryStorage, MemorySync } from '../adapters/fakes';
import { demoReply } from '../adapters/demoReply';
import type { InferenceRequest, InferenceResult } from '../ports';
import { analyzeWords, finishCheck } from './check';
import { createInferenceRouter } from './inferenceRouter';
import { flush, orderJobs, type Job } from './outbox';
import { createApp } from './app';
import { loadDemo } from './demo';

const json = (o: unknown, source: 'device' | 'cloud' = 'device'): InferenceResult => ({ raw: JSON.stringify(o), source });
const sym = (o: Partial<Record<string, unknown>> = {}) => ({ headache: 0, gi: 0, fatigue: 0, dizziness: 0, hints: [], unclear: false, ...o });
function setup(reply: (r: InferenceRequest) => InferenceResult, status = 'available', online = true) {
  const inf = new FakeInference(status, reply);
  return { inf, router: createInferenceRouter(inf, defaults, () => online) };
}
const explainReply = json({ title: 'Rest', body: 'Rest here.' });

describe('check pipeline: max 3 AI calls, code decides', () => {
  it('normal check = 2 calls (extract + explain)', async () => {
    const { inf, router } = setup(r => r.task === 'extract' ? json(sym({ headache: 1, gi: 1, fatigue: 1 })) : explainReply);
    const w = await analyzeWords('mild headache, bit nauseous, tired', 'en', router, defaults);
    const o = await finishCheck({ scores: w.scores, codeFlags: w.codeFlags, tests: null, prev: null, lang: 'en', callsSoFar: w.calls, inferredBy: w.source }, router, defaults);
    expect(o.verdict).toBe('no_higher');
    expect(o.calls).toBe(2);
    expect(inf.calls.map(c => c.task)).toEqual(['extract', 'explain']);
  });
  it('unclear words = 3 calls (extract + one follow-up + explain), never more', async () => {
    const { inf, router } = setup(r => r.task === 'extract' ? json(sym({ unclear: true })) : r.task === 'followup' ? json({ symptom: 'headache', question: 'Headache now?' }) : explainReply);
    const w = await analyzeWords('not great', 'en', router, defaults);
    expect(w.followup?.symptom).toBe('headache');
    const o = await finishCheck({ scores: { ...w.scores!, headache: 2 }, codeFlags: [], tests: null, prev: null, lang: 'en', callsSoFar: w.calls, inferredBy: w.source }, router, defaults);
    expect(o.calls).toBe(3);
    expect(inf.calls.length).toBeLessThanOrEqual(defaults.callBudget.check);
  });
  it('red-flag words: code goes straight to GO DOWN, no extraction call', async () => {
    const { inf, router } = setup(() => explainReply);
    const w = await analyzeWords("She's wobbly and can't walk straight", 'en', router, defaults);
    expect(w.codeFlags).toEqual(['ataxia']);
    const o = await finishCheck({ scores: w.scores, codeFlags: w.codeFlags, tests: null, prev: null, lang: 'en', callsSoFar: w.calls, inferredBy: w.source }, router, defaults);
    expect(o.verdict).toBe('go_down');
    expect(inf.calls.map(c => c.task)).toEqual(['explain']);
  });
  it('red flag still decided when Nano is slow/broken: template text, same verdict', async () => {
    const { router } = setup(() => { throw new Error('device crashed'); });
    const o = await finishCheck({ scores: null, codeFlags: ['breathless_rest'], tests: null, prev: null, lang: 'es', callsSoFar: 0, inferredBy: 'code' }, router, defaults);
    expect(o.verdict).toBe('go_down');
    expect(o.explain.source).toBe('template');
    expect(o.explain.title).toBe('Baja ahora');
  });
  it('guided test result decides (wobbly gait = ataxia = go down), not the AI', async () => {
    const { router } = setup(r => r.task === 'extract' ? json(sym({ headache: 2, gi: 2, hints: ['ataxia'] })) : explainReply);
    const w = await analyzeWords('bad headache and threw up, feel off', 'en', router, defaults);
    expect(w.needTests).toBe(true);
    const o = await finishCheck({ scores: w.scores, codeFlags: [], tests: { gait: 'wobbly', breathsPerMin: null, observed: [] }, prev: null, lang: 'en', callsSoFar: w.calls, inferredBy: w.source }, router, defaults);
    expect(o.verdict).toBe('go_down');
    expect(o.ruleIds).toEqual(['R-HACE']);
  });
});

describe('privacy guard: health words never go to the cloud', () => {
  it('no on-device model -> tap form, zero cloud calls (even online)', async () => {
    const { inf, router } = setup(() => json(sym(), 'cloud'), 'unavailable', true);
    const w = await analyzeWords('bad headache', 'en', router, defaults);
    expect(w.needForm).toBe(true);
    expect(inf.calls).toHaveLength(0);
  });
  it('ONLY_ON_DEVICE answered by the cloud (SDK#10635) is blocked', async () => {
    const { router } = setup(() => json(sym(), 'cloud'));
    const w = await analyzeWords('bad headache', 'en', router, defaults);
    expect(w.needForm).toBe(true);
  });
  it('extract uses only_on_device and never sends names (the words only)', async () => {
    const { inf, router } = setup(r => r.task === 'extract' ? json(sym()) : explainReply);
    await analyzeWords('fine', 'en', router, defaults);
    expect(inf.calls[0].mode).toBe('only_on_device');
  });
  it('slow device on health words -> error -> tap form, not cloud', async () => {
    const inf = new FakeInference('available', () => new Promise(() => {}) as any);
    const router = createInferenceRouter(inf, { ...defaults, timeouts: { deviceMs: 20, cloudMs: 20 } }, () => true);
    const w = await analyzeWords('bad headache', 'en', router, defaults);
    expect(w.needForm).toBe(true);
    expect(inf.calls.every(c => c.mode === 'only_on_device')).toBe(true);
  });
});

describe('outbox', () => {
  const job = (id: string, type: Job['type'], createdAt: number): Job => ({ id, type, createdAt, path: `x/${id}`, data: {}, state: 'waiting', tries: 0 });
  it('evacuation first, then checks, then questions', () => {
    const o = orderJobs([job('q', 'question', 1), job('c', 'check', 2), job('e', 'evac', 3)], defaults.outboxPriority);
    expect(o.map(j => j.id)).toEqual(['e', 'c', 'q']);
  });
  it('offline: nothing sent; online: everything sent', async () => {
    const sync = new MemorySync(), conn = new FakeConnectivity(false);
    const { router } = setup(r => json({ answer: 'a', caution: 'c' }, 'cloud'));
    const deps = { sync, connectivity: conn, router, prio: defaults.outboxPriority, now: () => 5 };
    let r = await flush([job('e', 'evac', 1)], deps);
    expect(r.sent).toBe(0);
    conn.online = true;
    r = await flush(r.jobs, deps);
    expect(r.sent).toBe(1);
    expect(sync.docs.has('x/e')).toBe(true);
  });
});

describe('app: one loop end to end (demo trip, fakes)', () => {
  const NOW = Date.parse('2026-11-29T18:00:00');
  const mk = (online = false, inf = new FakeInference('available', demoReply)) => {
    const sync = new MemorySync(), conn = new FakeConnectivity(online);
    const app = createApp({ env: 'test', inference: inf, sync, connectivity: conn, storage: new MemoryStorage() }, defaults, undefined, () => NOW);
    loadDemo(app);
    return { app, sync, conn, inf };
  };
  it('Today is home: no setup needed; the demo track gives tonight +543 m and an evening check due', () => {
    const { app } = mk();
    const f = app.facts();
    expect(f.lastNight?.sleepAltM).toBe(3867);
    expect(f.curAltM).toBe(4410);
    expect(f.gainTodayM).toBe(543);
    expect(f.arrivedAt).not.toBeNull();
    expect(app.planToday()?.place).toBe('Dingboche');
  });
  it('check -> go down -> evac queued offline -> signal -> sent first; names, medicines, words never synced', async () => {
    const { app, sync, conn } = mk();
    app.setShareNames(false);
    const pid = 'demo-sofia', text = 'Peor dolor de cabeza, vomité, y se tambalea';
    const w = await app.words(pid, text, 'es');
    const rec = await app.finish(pid, w, w.scores, null, text);
    expect(rec.verdict).toBe('go_down');
    expect(rec.descentAltM).toBe(3867); // where she last felt OK (>= 300 m lower)
    expect(w.scores).toBeNull(); // a red flag stops before any score...
    expect(rec.unscored).toBe(true); // ...so the record says so, never a fake 0/12
    expect(app.get().jobs.some(j => j.type === 'evac' && j.state !== 'sent')).toBe(true);
    conn.online = true;
    await app.syncNow();
    const keys = [...sync.docs.keys()];
    expect(keys.some(k => k.includes('/evac/'))).toBe(true);
    const synced = JSON.stringify([...sync.docs.values()]);
    for (const secret of ['Sofia', 'amlodipine', 'tambalea', 'Peor']) expect(synced).not.toContain(secret);
    expect(sync.docs.get(`trips/${app.get().tripId}/checks/${rec.id}`)).toMatchObject({ lls: null });
    expect(sync.docs.get(`trips/${app.get().tripId}/report/current`)).toMatchObject({ status: 'draft' }); // drafted by itself, agency approves
  });
  it('companion self-check arrives by QR; not OK = check in person (rule shown)', async () => {
    const { app } = mk();
    const r = await app.receiveCompanionResult({ personId: 'demo-tom', scores: { headache: 1, gi: 0, fatigue: 2, dizziness: 0 }, flags: [], at: NOW - 60_000 });
    expect(r.ok && r.rec.verdict).toBe('no_higher');
    expect(app.latest('demo-tom')?.by).toBe('companion');
    expect((await app.receiveCompanionResult({ personId: 'demo-tom', scores: { headache: 1, gi: 0, fatigue: 2, dizziness: 0 }, flags: [], at: NOW - 60_000 })).ok).toBe(false);
  });
  it('a GPS fix far from the trip (home, bad fix) is never used in an evacuation message', async () => {
    const { app } = mk();
    expect(app.recordPosition({ lat: 39.23, lng: -123.15, alt: null, acc: 5, at: NOW })).toBe(false); // California: dropped as a glitch
    app.replace(s => ({ ...s, pos: { lat: 39.23, lng: -123.15, alt: null, acc: 5, at: NOW } })); // even if a far fix got in somehow…
    expect(app.usablePos()).toBeNull(); // …it is never used: more than 50 km from every trip place
    const w = await app.words('demo-tom', "he's wobbly", 'en');
    const rec = await app.finish('demo-tom', w, w.scores, null, "he's wobbly");
    expect(rec.lat).toBeNull();
    expect(app.evacSms(rec, app.get().people[2])).not.toContain('39.23');
  });
  it('medicine question: queued for the cloud, never on the device; answer arrives unread on signal', async () => {
    const inf = new FakeInference('available', demoReply);
    const { app, conn } = mk(false, inf);
    expect(app.isMedQ('Can Sofia take ibuprofen with her blood-pressure pills?')).toBe(true);
    app.askMedicine('Can Sofia take ibuprofen with her blood-pressure pills?', 'en');
    await app.syncNow();
    expect(inf.calls.some(c => c.task === 'medq')).toBe(false);
    conn.online = true;
    await app.syncNow();
    expect(inf.calls.find(c => c.task === 'medq')?.mode).toBe('only_in_cloud');
    expect(app.get().answers[0]?.read).toBe(false);
  });
  it('plan re-check on signal: suggestions only, applied by a tap', async () => {
    const { app, conn } = mk();
    conn.online = true;
    await app.syncNow();
    const sg = app.get().suggestion!;
    expect(sg.items.length).toBeGreaterThan(0);
    const before = app.get().plan!.days.length;
    app.applySuggestion(0);
    expect(app.get().plan!.days.length).toBe(before + 1);
  });
  it('offline AI plan fill: Nano names the places, code looks up altitudes, unknown stay blank', async () => {
    const { app } = mk();
    const r = await app.fillPlan('Dingboche tomorrow, rest there, then Thukla camp and Lobuche, then Gorak Shep');
    expect(r.ok && r.source).toBe('device');
    expect(app.get().plan!.days.map(d => d.altM)).toEqual([4410, 4410, null, 4940, 5164]);
  });
  it('incident note: numbers that were not said are never invented', async () => {
    const inf = new FakeInference('available', r => r.task === 'incident' ? json({ events: [{ type: 'oxygen', detail: 'Oxygen 2 L/min, 4 mg given', minutesAgo: null }] }) : demoReply(r));
    const { app } = mk(false, inf);
    app.startDescent('demo-sofia');
    await app.incidentNote('gave her oxygen two litres... 2 litres per minute');
    expect(app.get().events.at(-1)!.detail).toBe('Oxygen 2 L/min, ? mg given');
  });
});
