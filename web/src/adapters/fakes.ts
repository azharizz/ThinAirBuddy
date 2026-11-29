// Test fakes for every port. Also used by the "demo" build when no Firebase config is present.
import type { GeoHit, GeoPort, ConnectivityPort, InferencePort, InferenceRequest, InferenceResult, StoragePort, SyncPort } from '../ports';

export class FakeInference implements InferencePort {
  calls: InferenceRequest[] = [];
  constructor(
    public status = 'available',
    public reply: (r: InferenceRequest) => Promise<InferenceResult> | InferenceResult = r => ({ raw: '{}', source: r.mode.endsWith('cloud') ? 'cloud' : 'device' }),
  ) {}
  async onDeviceStatus() { return this.status; }
  async generate(r: InferenceRequest) { this.calls.push(r); return this.reply(r); }
}

export class MemorySync implements SyncPort {
  docs = new Map<string, object>();
  fail = false;
  async put(path: string, data: object) { if (this.fail) throw new Error('offline'); this.docs.set(path, { ...(this.docs.get(path) ?? {}), ...data }); }
  async get(path: string) { const d = this.docs.get(path); return d ? { ...(d as Record<string, unknown>), id: path.split('/').pop() } : null; }
  async list(collection: string) {
    return [...this.docs].filter(([k]) => k.startsWith(collection + '/') && !k.slice(collection.length + 1).includes('/')).map(([k, v]) => ({ ...(v as Record<string, unknown>), id: k.split('/').pop() }));
  }
}

export class FakeConnectivity implements ConnectivityPort {
  constructor(public online = true) {}
  async check() { return this.online; }
}

export class MemoryStorage implements StoragePort {
  m = new Map<string, unknown>();
  load<T>(k: string) { return this.m.get(k) as T | undefined; }
  save(k: string, v: unknown) { this.m.set(k, v); }
}

/** Place search for tests: a fixed list, matched by name. */
export class FakeGeo implements GeoPort {
  constructor(public places: GeoHit[] = []) {}
  async search(q: string) { return this.places.filter(p => p.name.toLowerCase().startsWith(q.toLowerCase())); }
  async elevation(pts: { lat: number; lng: number }[]) { return pts.map(p => this.places.find(x => Math.abs(x.lat - p.lat) < 1e-3 && Math.abs(x.lng - p.lng) < 1e-3)?.altM ?? 3000); }
}
