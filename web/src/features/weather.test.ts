// The forecast is live: refetched, compared with the earlier one, and aged honestly.
import { describe, expect, it } from 'vitest';
import { changeText, fetchForecast, lastForecastDate, mergeForecast, nightAt, type Weather } from './weather';

const W = (lows: number[], savedAt = 0): Weather => ({ savedAt, source: 'open-meteo', nights: lows.map((lowC, k) => ({ place: 'Namche', date: `2026-12-0${k + 1}`, lowC })) });

describe('live forecast', () => {
  it('a change of 3 °C or more keeps the earlier value; smaller wobbles do not', () => {
    const m = mergeForecast(W([-8, -9, -10], 1), W([-13, -10, -10], 2));
    expect(m.nights[0]).toMatchObject({ lowC: -13, prevC: -8, prevAt: 1 });
    expect(m.nights[1].prevC).toBeUndefined();
    expect(changeText(m.nights[0])).toBe('Colder than the earlier forecast: -8 → -13 °C');
  });
  it('the earlier value survives a later small update while the gap is still 3 °C or more', () => {
    const a = mergeForecast(W([-8], 1), W([-13], 2)), b = mergeForecast(a, W([-12], 3));
    expect(b.nights[0]).toMatchObject({ lowC: -12, prevC: -8, prevAt: 1 });
    const c = mergeForecast(b, W([-10], 4)); // back within 3 °C of the first forecast: nothing to report
    expect(c.nights[0].prevC).toBeUndefined();
  });
  it('a simulated forecast is never the "earlier" one', () => {
    expect(mergeForecast({ ...W([5]), source: 'sim' }, W([-10])).nights[0].prevC).toBeUndefined();
  });
  it('parses several places, the current temperature and 16 days', async () => {
    const body = [0, 1].map(i => ({ current: { temperature_2m: -7.4 + i }, daily: { time: Array.from({ length: 16 }, (_, k) => `2026-12-${String(k + 1).padStart(2, '0')}`), temperature_2m_min: Array.from({ length: 16 }, () => -9.6 + i) } }));
    const fake = (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
    const w = (await fetchForecast([{ name: 'Namche', lat: 27.8, lng: 86.7, altM: 3440 }, { name: 'Huaraz', lat: -9.5, lng: -77.5, altM: 3051 }], 5, fake))!;
    expect(w.nights).toHaveLength(32);
    expect(w.now).toEqual([{ place: 'Namche', tempC: -7 }, { place: 'Huaraz', tempC: -6 }]);
    expect(nightAt(w, 'Huaraz (rest)', '2026-12-02')?.lowC).toBe(-9);
    expect(lastForecastDate(w)).toBe('2026-12-16');
  });
  it('no network: null, never a made-up number', async () => {
    const fail = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    expect(await fetchForecast([{ name: 'X', lat: 1, lng: 2, altM: null }], 0, fail)).toBeNull();
  });
});
