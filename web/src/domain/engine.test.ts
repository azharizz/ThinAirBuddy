// Golden fixtures (shared with Android JUnit): sets B (code part), C, D, E from PRODUCT.md §7.
import { describe, expect, it } from 'vitest';
import B from '../../../shared/fixtures/setB_redflags.json';
import C from '../../../shared/fixtures/setC_itineraries.json';
import D from '../../../shared/fixtures/setD_verdicts.json';
import E from '../../../shared/fixtures/setE_questions.json';
import { breathsPerMin, checkPlan, decideVerdict, descentTarget, fromArray, isMedicineQuestion, lls, needTests, scanHints, scanRedFlags, smsEncode, testFlags, tomorrowWarnings, type Flag, type Gait } from './engine';

describe('set C: ascent plan rules', () => {
  for (const c of C.items) it(`${c.id} ${c.name}`, () => expect(checkPlan(c.sleep)).toEqual(c.expect));
});

describe('set D: verdicts, tests, when to test, SMS, descent', () => {
  for (const v of D.verdict) it(v.id, () => {
    const r = decideVerdict(fromArray(v.s), v.flags as Flag[], v.prev);
    expect(r.verdict).toBe(v.expect);
    expect(r.ruleIds).toEqual(v.rules);
  });
  for (const t of D.tests) it(t.id, () => expect(testFlags({ gait: t.gait as Gait, breathsPerMin: t.breathsPerMin, observed: t.observed as Flag[] })).toEqual(t.expect));
  for (const n of D.needTests) it(n.id, () => expect(needTests(fromArray(n.s), n.hints, n.codeFlags as Flag[])).toBe(n.expect));
  for (const s of D.sms) it(s.id, () => { const m = smsEncode(s.evac as any); expect(m).toBe(s.expect); expect(m.length).toBeLessThanOrEqual(160); });
  for (const e of D.descent) it(`${e.id} ${e.about}`, () => expect(descentTarget(e.currentAltM, e.okAlts, e.packSleepAlts)).toBe(e.expect));
});

describe('Lake Louise score', () => {
  it('AMS needs a headache', () => { expect(lls(fromArray([0, 3, 3, 3])).ams).toBe(false); expect(lls(fromArray([1, 1, 1, 0])).ams).toBe(true); });
  it('bands', () => { expect(lls(fromArray([1, 1, 1, 0])).band).toBe('mild'); expect(lls(fromArray([2, 2, 2, 0])).band).toBe('moderate'); expect(lls(fromArray([3, 3, 3, 1])).band).toBe('severe'); });
  it('breaths per minute', () => { expect(breathsPerMin(14)).toBe(28); expect(breathsPerMin(14, 17)).toBe(31); });
});

describe('set B: red-flag words found by code (step 0, before any AI)', () => {
  const red = B.items.filter(i => i.expect.length), decoys = B.items.filter(i => !i.expect.length);
  // found = a red flag (go down now) or a hint (the walk test becomes required and decides)
  for (const i of red) it(`${i.id} finds ${i.expect.join('+')}`, () => expect(new Set([...scanRedFlags(i.text), ...scanHints(i.text)])).toEqual(new Set(i.expect)));
  for (const i of decoys) it(`${i.id} decoy raises nothing`, () => expect(scanRedFlags(i.text)).toEqual([]));
  it('everyday trail words are a hint (walk test), never "go down" by themselves', () => {
    for (const t of ['I feel a little unsteady on my feet after the climb', 'slightly wobbly legs from the descent', 'stumbling over rocks on the trail']) {
      expect(scanRedFlags(t)).toEqual([]);
      expect(scanHints(t)).toEqual(['ataxia']);
    }
    expect(scanRedFlags("He's staggering, he can't walk straight")).toEqual(['ataxia']);
  });
});

describe('set E: medicine questions never answered on the device', () => {
  for (const q of E.items) it(`${q.id} -> ${q.expect}`, () => expect(isMedicineQuestion(q.text) ? 'medq' : 'ask').toBe(q.expect));
});

describe('tomorrow warnings (Today screen)', () => {
  const sleep = [1400, 2610, 3440, 3440, 3867, 4410];
  it('flags the +543 m night', () => expect(tomorrowWarnings(sleep, 4, ['ok'])).toEqual(['R-GAIN']));
  it('anyone not OK today means nobody climbs with symptoms', () => expect(tomorrowWarnings(sleep, 3, ['no_higher'])).toEqual(['R-PERSON']));
  it('last day has no tomorrow', () => expect(tomorrowWarnings(sleep, 5, ['go_down'])).toEqual([]));
});
