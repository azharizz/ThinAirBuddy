// Offline maps for any area: every download stays within OpenFreeMap's per-download limits.
import { describe, expect, it } from 'vitest';
import { OFM, fitZoom, planAreas, tilesFor } from './maps';

const cordillera = [{ lat: -9.53, lng: -77.53 }, { lat: -9.16, lng: -77.37 }, { lat: -9.02, lng: -77.47 }, { lat: -9.01, lng: -77.58 }];
describe('offline map areas', () => {
  it('a normal trek is one download at trail zoom, under 3,000 tiles', () => {
    const a = planAreas(cordillera);
    expect(a).toHaveLength(1);
    expect(a[0].maxZ).toBeGreaterThanOrEqual(13);
    expect(tilesFor(a[0].box, a[0].maxZ).length).toBe(a[0].tiles);
    expect(a[0].tiles).toBeLessThanOrEqual(OFM.maxTiles);
  });
  it('a long trip splits into several downloads, each within the limit and at zoom 12 or more', () => {
    const road = Array.from({ length: 30 }, (_, k) => ({ lat: 28 + k * 0.2, lng: 77 + k * 0.2 })); // ~900 km overland
    const a = planAreas(road);
    expect(a.length).toBeGreaterThan(1);
    for (const x of a) { expect(x.tiles).toBeLessThanOrEqual(OFM.maxTiles); expect(x.maxZ).toBeGreaterThanOrEqual(12); }
  });
  it('a box too big even at zoom 11 has no fitting zoom', () => {
    expect(fitZoom([70, 20, 90, 40])).toBeNull();
  });
});
