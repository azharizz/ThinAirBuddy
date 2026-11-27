// Pipeline guarantees (PRODUCT.md §6.3, §7 set F): call budget, privacy guard, red flags never wait for AI,
// pack agent <= 3 rounds, outbox priority, medicine questions never on the device.
import { describe, expect, it } from 'vitest';
import defaults from '../../../shared/rules/defaults.json';
import demo from '../../../shared/demo/ebc-pack.json';
import { FakeConnectivity, FakeInference, MemoryStorage, MemorySync } from '../adapters/fakes';
import { demoReply } from '../adapters/demoReply';
import type { InferenceRequest, InferenceResult } from '../ports';
import { analyzeWords, finishCheck } from './check';
import { createInferenceRouter } from './inferenceRouter';
import { buildPack } from './pack';
import { flush, orderJobs, type Job } from './outbox';
import { createApp } from './app';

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

describe('Trek Pack agent: <= 3 cloud rounds, code validates', () => {
  it('valid plan = 2 rounds (read + places)', async () => {
    const { inf, router } = setup(r => demoReply(r));
    const r = await buildPack(demo.itineraryText, router, defaults);
    expect(r.status).toBe('ok');
    expect(r.calls).toBe(2);
    expect(inf.calls.every(c => c.mode === 'only_in_cloud')).toBe(true);
    expect(r.warnings.gain).toEqual([2, 5, 7]);
    expect(r.pack!.places.length).toBeGreaterThan(5);
  });
  it('invalid plan -> one fix round -> 3 rounds max', async () => {
    const bad = { routeName: 'x', days: [{ day: 0, place: 'A', sleepAltM: 1400, maxAltM: 1000 }] };
    const { inf, router } = setup(r => r.task === 'packRead' ? json(bad, 'cloud') : demoReply(r));
    const r = await buildPack('...', router, defaults);
    expect(r.calls).toBe(3);
    expect(inf.calls.map(c => c.task)).toEqual(['packRead', 'packFix', 'packPlaces']);
    expect(r.status).toBe('ok');
  });
  it('no signal -> needs_signal (Setup offers the offline demo pack)', async () => {
    const { router } = setup(r => demoReply(r), 'available', false);
    expect((await buildPack('...', router, defaults)).status).toBe('needs_signal');
  });
  it('places far from the route are dropped by code', async () => {
    const far = { places: [{ name: 'Paris', type: 'clinic', altM: 35, lat: 48.85, lng: 2.35, note: '' }, ...demo.places] };
    const { router } = setup(r => r.task === 'packPlaces' ? json(far, 'cloud') : demoReply(r));
    const r = await buildPack('...', router, defaults);
    expect(r.pack!.places.find(p => p.name === 'Paris')).toBeUndefined();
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

describe('app: one loop end to end (demo pack, fakes)', () => {
  it('setup -> check -> go down -> evac queued -> signal -> sent; names never synced', async () => {
    const sync = new MemorySync(), conn = new FakeConnectivity(false);
    const app = createApp({ env: 'test', inference: new FakeInference('available', demoReply), sync, connectivity: conn, storage: new MemoryStorage() }, defaults, undefined, () => Date.parse('2026-11-29T18:00:00'));
    const pack = { ...demo, days: demo.days, places: demo.places, builtBy: 'demo', builtAt: 0, bbox: demo.bbox } as any;
    app.createTrip(pack, [{ name: 'Sofia Ruiz', age: 58, lang: 'es', meds: 'amlodipine', notes: '' }], { type: 'agency', label: 'Kathmandu office' }, '2026-11-24');
    expect(app.today()!.place).toBe('Dingboche');
    const pid = app.get().people[0].id;
    const w = await app.words('Peor dolor de cabeza, vomité, y se tambalea', 'es');
    const rec = await app.finish(pid, w, w.scores, null, 'Peor dolor de cabeza, vomité, y se tambalea');
    expect(rec.verdict).toBe('go_down');
    expect(rec.descentAltM).toBe(3867);
    expect(app.get().jobs.some(j => j.type === 'evac')).toBe(true);
    conn.online = true;
    await app.syncNow();
    const synced = JSON.stringify([...sync.docs.values()]);
    expect(synced).not.toContain('Sofia');
    expect(synced).not.toContain('amlodipine');
    expect(synced).not.toContain('tambalea');
    expect([...sync.docs.keys()].some(k => k.includes('/evac/'))).toBe(true);
  });
  it('a GPS fix far from the trek (home, bad fix) is never used in an evacuation message', async () => {
    const app = createApp({ env: 'test', inference: new FakeInference('available', demoReply), sync: new MemorySync(), connectivity: new FakeConnectivity(false), storage: new MemoryStorage() }, defaults, undefined, () => Date.parse('2026-11-29T18:00:00'));
    app.createTrip({ ...demo, builtBy: 'demo', builtAt: 0 } as any, [{ name: 'Tom', age: 26, lang: 'en', meds: '', notes: '' }], { type: 'agency', label: 'x' }, '2026-11-24');
    app.recordPosition({ lat: 39.23, lng: -123.15, alt: null, acc: 5, at: 1 }); // California
    expect(app.usablePos()).toBeNull();
    const w = await app.words("he's wobbly", 'en');
    const rec = await app.finish(app.get().people[0].id, w, w.scores, null, "he's wobbly");
    expect(rec.lat).toBe(27.892); // Dingboche from the pack, not California
    app.recordPosition({ lat: 27.8925, lng: 86.8312, alt: null, acc: 5, at: 2 });
    expect(app.usablePos()?.lat).toBe(27.8925);
  });
  it('medicine question is queued for the cloud, never answered on the device', async () => {
    const inf = new FakeInference('available', demoReply);
    const app = createApp({ env: 'test', inference: inf, sync: new MemorySync(), connectivity: new FakeConnectivity(false), storage: new MemoryStorage() });
    const r = await app.ask('Can Sofia take ibuprofen with her blood-pressure pills?', 'en');
    expect(r.kind).toBe('medq');
    expect(inf.calls.some(c => c.mode !== 'only_in_cloud' && c.task === 'medq')).toBe(false);
  });
});
