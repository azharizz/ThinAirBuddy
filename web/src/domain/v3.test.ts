// Golden tests for the v3 code features (PRODUCT.md §7 sets H, K, L, M + track facts). Code only, no AI.
import { describe, expect, it } from 'vitest';
import { deltas, opener } from './history';
import { measuredFlow, minutesToFirstLight, oxygenPlan, oxygenWarnings, to15, type Oxygen } from './oxygen';
import { addRestAfter, daysFromNames, lookupPlace, planWarnings, routePlan } from './plan';
import { arrivedAt, descentInfo, nearestSignal, nights, trackFacts, type TrackPt } from './track';

const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).getTime();

describe('plan warnings (set C/M)', () => {
  it('EBC classic: day 5 Dingboche +543 m with a rest day after is amber; Namche +830 m with rest after is amber', () => {
    const p = routePlan('EBC classic');
    const w = planWarnings(p.days, p.start.altM);
    expect(w[1]).toMatchObject({ lvl: 'a', rule: 'R-GAIN' }); // Namche 3440 from 2610 = +830, rest day follows
    expect(w[4]).toMatchObject({ lvl: 'a', rule: 'R-GAIN' }); // Dingboche 4410 from 3867 = +543, rest day follows
    expect(w[6]).toMatchObject({ lvl: 'r', rule: 'R-GAIN' }); // Lobuche +530, no rest day after
  });
  it('no rest day after a big gain is red; adding a rest day turns it amber', () => {
    const days = [{ place: 'A', altM: 3500, src: 'manual' as const }, { place: 'B', altM: 4100, src: 'manual' as const }, { place: 'C', altM: 4500, src: 'manual' as const }];
    expect(planWarnings(days, 3300)[1]?.lvl).toBe('r');
    expect(planWarnings(addRestAfter(days, 1), 3300)[1]?.lvl).toBe('a');
  });
  it('a 4th climbing night in a row above 3,000 m asks for a rest day', () => {
    const days = [3100, 3300, 3500, 3700, 3900].map((a, i) => ({ place: `P${i}`, altM: a, src: 'manual' as const }));
    const w = planWarnings(days, 2900);
    expect(w.slice(0, 3).every(x => x === null)).toBe(true);
    expect(w[3]).toMatchObject({ rule: 'R-REST' });
  });
  it('day visits skip the sleeping rules (set M)', () => {
    const p = routePlan('Jade Dragon cable car');
    const w = planWarnings(p.days, p.start.altM);
    expect(w[1]).toMatchObject({ lvl: 'i', rule: 'R-VISIT' });
    expect(w[2]).toBeNull(); // back to 2,400 m: compared with the last NIGHT, not the visit
  });
  it('a >1,500 m single jump by vehicle is amber, not red (set M)', () => {
    const w = planWarnings([{ place: 'Lhasa', altM: 3650, src: 'manual' }], 1400);
    expect(w[0]).toMatchObject({ lvl: 'a', rule: 'R-JUMP' });
  });
  it('a missing altitude is flagged, never guessed', () => {
    expect(planWarnings([{ place: 'Thukla camp', altM: null, src: 'ai_device' }], 4410)[0]).toMatchObject({ rule: 'R-MISSING' });
  });
  it('offline fill: gazetteer altitudes, rest days copied, unknown places blank (set I)', () => {
    const d = daysFromNames([{ place: 'dingboche' }, { place: '', rest: true }, { place: 'Thukla camp' }, { place: 'Lobuche' }], 'ai_device');
    expect(d.map(x => x.altM)).toEqual([4410, 4410, null, 4940]);
    expect(d[1].place).toBe('Dingboche (rest)');
    expect(lookupPlace('Namche Bazaar (rest)')?.altM).toBe(3440);
  });
});

describe('oxygen (sets H + L)', () => {
  const base: Oxygen = { cylinders: [{ litres: 4, startBar: 300 }, { litres: 4, startBar: 300 }], inUse: 0, since: at(27, 2, 30), flowLpm: 2, reads: [] };
  it('PRODUCT example: 2 x 4 L at 300 bar, 2 L/min = ~8 h 24 min each, ~16 h 48 min total', () => {
    const p = oxygenPlan(base, at(27, 2, 30))!;
    expect(Math.round(p.per[0].minutes)).toBe(504);
    expect(Math.round(p.totalMin)).toBe(1008);
    expect(oxygenWarnings(p, 120, 210)).toEqual([]);
  });
  it('no flow typed = no estimate (the app never sets a flow)', () => {
    expect(oxygenPlan({ ...base, flowLpm: null }, at(27, 3))).toBeNull();
  });
  it('cold alone is not a leak: 300 bar filled at 15 °C reads ~275 at -9 °C', () => {
    expect(Math.round(300 * (273 - 9) / 288)).toBe(275);
    expect(to15(275, -9)).toBeCloseTo(300, 0);
    const o = { ...base, reads: [{ cyl: 0, at: at(27, 2, 30), gaugeBar: 300, tempC: 15 }, { cyl: 0, at: at(27, 3, 30), gaugeBar: Math.round((300 - 2 * 60 / 4) * 264 / 288), tempC: -9 }] };
    const m = measuredFlow(o)!;
    expect(m.lpm).toBeGreaterThan(1.8); expect(m.lpm).toBeLessThan(2.2);
    expect(oxygenPlan(o, at(27, 3, 30))!.leak).toBe(false);
  });
  it('real use above set flow +15% warns about leaks and uses the measured flow', () => {
    const o = { ...base, reads: [{ cyl: 0, at: at(27, 2, 30), gaugeBar: 300, tempC: 15 }, { cyl: 0, at: at(27, 3, 30), gaugeBar: 300 - 3 * 60 / 4, tempC: 15 }] };
    const p = oxygenPlan(o, at(27, 3, 30))!;
    expect(p.measured!.lpm).toBeCloseTo(3, 5);
    expect(p.leak).toBe(true);
    expect(Math.round(p.per[0].minutes)).toBe(Math.round((255 - 20) * 4 * 0.9 / 3));
  });
  it('warns when oxygen may not last the way down or the night; last cylinder', () => {
    const o: Oxygen = { cylinders: [{ litres: 2, startBar: 100 }], inUse: 0, since: at(27, 22), flowLpm: 4, reads: [] };
    const p = oxygenPlan(o, at(27, 22))!;
    expect(oxygenWarnings(p, 120, minutesToFirstLight(at(27, 22)))).toEqual(['short_descent', 'short_night', 'last_cylinder']);
    expect(minutesToFirstLight(at(27, 22))).toBe(480);
    expect(minutesToFirstLight(at(27, 12))).toBeNull();
  });
});

describe('history (set K)', () => {
  const last = { at: at(27, 18, 30), scores: { headache: 1, gi: 0, fatigue: 2, dizziness: 0 }, total: 3 };
  it('the opening question comes from the last check, in their language', () => {
    expect(opener(last, 'en')).toBe('At 18:30 you had a mild headache. Better, same or worse? Any nausea, tiredness, dizziness?');
    expect(opener(last, 'es')).toContain('A las 18:30 tenías dolor de cabeza leve');
    expect(opener(null, 'en')).toContain('How do you feel');
  });
  it('items are scored fresh; deltas only describe the change', () => {
    expect(deltas({ headache: 2, gi: 2, fatigue: 2, dizziness: 2 }, last)).toEqual({ headache: 1, gi: 2, fatigue: 0, dizziness: 2 });
  });
});

describe('track facts (set G, replayed track)', () => {
  // Night at Namche (3,440), walk to Tengboche, night at Tengboche (3,867), walk to Dingboche (4,410) today, arrived 12:10.
  const P = (d: number, h: number, m: number, lat: number, lng: number, alt: number, data = false): TrackPt => ({ t: at(d, h, m), lat, lng, alt, data, sig: data ? 3 : 0 });
  const trail: TrackPt[] = [
    P(25, 22, 0, 27.8048, 86.714, 3445), P(25, 23, 30, 27.8048, 86.714, 3436), P(26, 2, 0, 27.8048, 86.714, 3440),
    P(26, 8, 0, 27.8048, 86.714, 3440, true), P(26, 9, 0, 27.8195, 86.7349, 3550), P(26, 10, 30, 27.8250, 86.7500, 3250), P(26, 12, 30, 27.8362, 86.7642, 3867),
    P(26, 22, 30, 27.8362, 86.7642, 3870), P(27, 1, 0, 27.8362, 86.7642, 3864),
    P(27, 8, 0, 27.8362, 86.7642, 3867), P(27, 8, 50, 27.8326, 86.7765, 3820), P(27, 9, 40, 27.8573, 86.7946, 3985, true),
    P(27, 10, 30, 27.8700, 86.8100, 4010), P(27, 11, 20, 27.8800, 86.8200, 4190), P(27, 12, 10, 27.892, 86.831, 4410),
    P(27, 12, 20, 27.8921, 86.8311, 4412), P(27, 12, 40, 27.8920, 86.8312, 4408),
  ];
  it('sleeping altitude = night median; gain since last night', () => {
    expect(nights(trail)).toEqual([{ date: '2026-11-25', sleepAltM: 3440 }, { date: '2026-11-26', sleepAltM: 3867 }]);
    const f = trackFacts(trail, at(27, 18));
    expect(f.lastNight?.sleepAltM).toBe(3867);
    expect(f.curAltM).toBe(4410);
    expect(f.gainTodayM).toBe(543);
    expect(f.gain2DaysM).toBe(970);
  });
  it('arrival detected after 15 min without moving at a village, 60 min elsewhere (evening-check reminder)', () => {
    const dingboche = [{ name: 'Dingboche', lat: 27.892, lng: 86.831, altM: 4410 }];
    expect(arrivedAt(trail, at(27, 12, 20), dingboche)).toBeNull();
    expect(arrivedAt(trail, at(27, 12, 26), dingboche)).toBe(at(27, 12, 10));
    expect(arrivedAt(trail, at(27, 12, 40))).toBeNull(); // unknown place: could be a tea break
    expect(arrivedAt(trail, at(27, 18))).toBe(at(27, 12, 10));
    // a 30-min tea break at Somare (not a stop of the plan) on the way up is not an arrival
    const tea = [...trail.slice(0, 13), P(27, 10, 45, 27.8701, 86.8101, 4012), P(27, 11, 0, 27.8700, 86.8100, 4010)];
    expect(arrivedAt(tea, at(27, 11, 0), dingboche)).toBeNull();
  });
  it('the way down = own trail reversed, ETA from own uphill time x 0.6', () => {
    // Deboche (3,820 m) is the latest point at or below Tengboche's 3,867 m: reaching it is enough.
    const d = descentInfo(trail, 3867)!;
    expect(d.name).toBe('Deboche');
    expect(d.upMin).toBe(200); // 08:50 -> 12:10 walking; standing in Dingboche after arrival doesn't count
    expect(d.estDownMin).toBe(120);
  });
  it('nearest signal spot measured on this trip', () => {
    const s = nearestSignal(trail)!;
    expect(s.name).toBe('Pangboche');
    expect(s.downMin).toBe(90); // 09:40 -> 12:10 walking up = 150 min, x 0.6 down
  });
});

import { decode, encodeJoin, encodePlan, encodeResult } from '../features/pairing';
describe('QR pairing payloads (offline, <= 1 KB)', () => {
  it('plan round-trips and stays small', () => {
    const p = routePlan('EBC classic', 0, '2026-11-23');
    const t = encodePlan(p);
    expect(t.length).toBeLessThan(1024);
    const d = decode(t);
    expect(d.kind === 'plan' && d.plan.days.map(x => x.altM)).toEqual(p.days.map(x => x.altM));
  });
  it('result and join round-trip; junk is rejected', () => {
    const r = decode(encodeResult('t-0123456789abcdef0123', 'demo-tom', { headache: 1, gi: 0, fatigue: 2, dizziness: 0 }, ['ataxia'], 1764300000000));
    expect(r).toMatchObject({ kind: 'result', personId: 'demo-tom', flags: ['ataxia'], scores: { fatigue: 2 } });
    const j = decode(encodeJoin('https://x.app', { tripId: 't-0123456789abcdef0123', personId: 'p3', name: 'Tom', lang: 'en', leader: 'Dawa', plan: 'EBC classic' }));
    expect(j).toMatchObject({ kind: 'join', companion: { name: 'Tom', leader: 'Dawa' } });
    expect(decode('TAB1|R|t|p|9,0,0,0||1').kind).toBe('unknown');
    expect(decode('hello').kind).toBe('unknown');
    expect(decode('https://x.app/#/follow/t-0123456789abcdef0123')).toEqual({ kind: 'follow', tripId: 't-0123456789abcdef0123' });
  });
});

import { createApp } from '../features/app';
import { FakeConnectivity, FakeInference, MemoryStorage, MemorySync } from '../adapters/fakes';
describe('GPS glitches never enter the track', () => {
  it('a fix 12,000 km away 1 minute later is dropped', () => {
    const app = createApp({ env: 'test', inference: new FakeInference(), sync: new MemorySync(), connectivity: new FakeConnectivity(false), storage: new MemoryStorage() });
    expect(app.recordPosition({ lat: 27.892, lng: 86.831, alt: 4410, acc: 5, at: 1_000_000 })).toBe(true);
    expect(app.recordPosition({ lat: 37.42, lng: -122.08, alt: 5, acc: 5, at: 1_060_000 })).toBe(false);
    expect(app.get().trail.map(p => p.alt)).toEqual([4410]);
  });
});

describe('AI plan fill: rest nights come from repeated places, not the model flag', () => {
  it('Nano output with "rest" on every night keeps the real places (measured 2026-11-30)', () => {
    const nano = [{ place: 'Lukla', rest: true, altM: null }, { place: 'Phakding', rest: true, altM: null }, { place: 'Namche Bazaar', rest: true, altM: 3440 },
      { place: 'Namche Bazaar', rest: true, altM: 3440 }, { place: 'Tengboche', rest: true, altM: 3860 }, { place: 'Dingboche', rest: true, altM: 4410 }];
    expect(daysFromNames(nano, 'ai_device').map(d => d.place)).toEqual(['Lukla', 'Phakding', 'Namche Bazaar', 'Namche Bazaar (rest)', 'Tengboche', 'Dingboche']);
  });
  it('an empty or "rest day" place is a rest night', () => {
    expect(daysFromNames([{ place: 'Namche', rest: false }, { place: 'rest day', rest: true }, { place: '', rest: true }], 'ai_cloud').map(d => d.place)).toEqual(['Namche', 'Namche (rest)', 'Namche (rest)']);
  });
});
