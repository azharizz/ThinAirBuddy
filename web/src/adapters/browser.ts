import type { ConnectivityPort, InferencePort, StoragePort, SyncPort } from '../ports';
/** Set while wiping the device (Start fresh): no tab may save its in-memory state back before it reloads. */
let frozen = false;
export const freezeStorage = () => { frozen = true; };

/** Real check: a tiny no-cache request with a short timeout. navigator.onLine is not trusted. */
export class FetchConnectivity implements ConnectivityPort {
  constructor(private url = 'https://www.gstatic.com/generate_204', private timeoutMs = 4000) {}
  /** Two tries: one slow or dropped request on a busy device must not flip the whole app to "No signal". */
  async check() {
    for (let i = 0; i < 2; i++) {
      try { await fetch(this.url, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(this.timeoutMs) }); return true; }
      catch { /* try once more */ }
    }
    return false;
  }
}

export class LocalStorage implements StoragePort {
  load<T>(k: string) { try { const v = localStorage.getItem(`tab:${k}`); return v == null ? undefined : (JSON.parse(v) as T); } catch { return undefined; } }
  save(k: string, v: unknown) { if (frozen) return; try { localStorage.setItem(`tab:${k}`, JSON.stringify(v)); } catch { /* storage full or blocked */ } }
}

/** DEMO mode only (no Firebase project): a "cloud" shared by the tabs of this browser, so the follow page in another
 *  tab shows what the phone synced. It only receives data when the real connectivity check says there is signal. */
export class LocalSync implements SyncPort {
  private all(): Record<string, Record<string, unknown>> { try { return JSON.parse(localStorage.getItem('tab:democloud') ?? '{}'); } catch { return {}; } }
  async put(path: string, data: object) { const a = this.all(); a[path] = { ...(a[path] ?? {}), ...data }; localStorage.setItem('tab:democloud', JSON.stringify(a)); }
  async get(path: string) { const d = this.all()[path]; return d ? { ...d, id: path.split('/').pop() } : null; }
  async list(col: string) {
    return Object.entries(this.all()).filter(([k]) => k.startsWith(col + '/') && !k.slice(col.length + 1).includes('/')).map(([k, v]) => ({ ...v, id: k.split('/').pop() }));
  }
}

/** No Firebase project configured: no AI at all (never canned answers). Checks use the tap form, cloud jobs wait. */
export class NoInference implements InferencePort {
  async onDeviceStatus() { return 'no_api'; }
  async generate(): Promise<never> { throw new Error('AI not connected: add the Firebase config (web/.env.local)'); }
}
