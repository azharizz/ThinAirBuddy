// Places anywhere in the world: search, picking a match, map-pin altitude, offline reuse, GPS filling a gap.
import { describe, expect, it } from 'vitest';
import defaults from '../../../shared/rules/defaults.json';
import { FakeConnectivity, FakeGeo, FakeInference, MemoryStorage, MemorySync } from '../adapters/fakes';
import { lookupPlace } from '../domain/plan';
import { createApp } from './app';

const PERU = [
  { name: 'Huaraz', region: 'Ancash, Peru', lat: -9.526, lng: -77.529, altM: 3051 },
  { name: 'Huaraz', region: 'Somewhere, Far', lat: 40.1, lng: 10.2, altM: 12 },
  { name: 'Chacas', region: 'Ancash, Peru', lat: -9.162, lng: -77.366, altM: 3360 },
];
async function make(online = true, storage = new MemoryStorage()) {
  const geo = new FakeGeo(PERU), conn = new FakeConnectivity(online);
  const app = createApp({ env: 'test', inference: new FakeInference(), sync: new MemorySync(), connectivity: conn, storage, geo }, defaults, undefined, () => Date.UTC(2026, 10, 30, 12));
  await app.syncNow();
  return { app, geo, conn, storage };
}

describe('places anywhere', () => {
  it('a picked match fills name, position and grid altitude; same-name places far away sort last', async () => {
    const { app } = await make();
    app.addDay(); app.setStart({ place: 'Lima', altM: 150 });
    app.pickPlace(0, PERU[2]); // Chacas first, so "near" is Peru
    app.addDay();
    const hits = await app.findPlaces('Huaraz', app.nearFor(1));
    expect(hits[0].region).toBe('Ancash, Peru');
    app.pickPlace(1, hits[0]);
    const d = app.get().plan!.days[1];
    expect(d).toMatchObject({ place: 'Huaraz', altM: 3051, lat: -9.526, src: 'lookup' });
  });

  it('a learned place fills offline later, and after a restart', async () => {
    const storage = new MemoryStorage();
    const { app } = await make(true, storage);
    app.addDay(); app.pickPlace(0, PERU[0]);
    expect(lookupPlace('Huaraz (rest)')?.altM).toBe(3051);
    const again = createApp({ env: 'test', inference: new FakeInference(), sync: new MemorySync(), connectivity: new FakeConnectivity(false), storage }, defaults);
    again.addDay(); again.editDay(1, { place: 'huaraz' });
    expect(again.get().plan!.days[1]).toMatchObject({ altM: 3051, lat: -9.526 });
  });

  it('a map pin gives the ground altitude only when the day has none', async () => {
    const { app } = await make();
    app.addDay(); app.editDay(0, { place: 'Camp 1' });
    expect(await app.setDayPosition(0, -9.162, -77.366)).toBe(3360);
    expect(app.get().plan!.days[0]).toMatchObject({ altM: 3360, src: 'map' });
    app.editDay(0, { altM: 3400 });
    expect(await app.setDayPosition(0, -9.526, -77.529)).toBeNull();
    expect(app.get().plan!.days[0].altM).toBe(3400);
  });

  it('offline: no search, no pin altitude, nothing invented', async () => {
    const { app } = await make(false);
    app.addDay();
    expect(await app.findPlaces('Huaraz', null)).toEqual([]);
    expect(await app.setDayPosition(0, -9.5, -77.5)).toBeNull();
    expect(app.get().plan!.days[0].altM).toBeNull();
  });
});
