import { collection, doc, getDoc, getDocs, setDoc, type Firestore } from 'firebase/firestore';
import type { SyncPort } from '../ports';

/** A write or read that never settles (weak signal, a cache wiped under it) must not freeze the outbox: fail it, retry next pass. */
const within = <T,>(p: Promise<T>, ms = 20_000) => Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

/** Firestore adapter. Writes are idempotent (doc id = job id), so retries are safe. Reused from Nobody Missing. */
export class FirestoreSync implements SyncPort {
  constructor(private db: Firestore) {}
  async put(path: string, data: object) { await within(setDoc(doc(this.db, path), data, { merge: true })); }
  async get(path: string) { const d = await within(getDoc(doc(this.db, path))); return d.exists() ? { id: d.id, ...d.data() } : null; }
  async list(col: string) { return (await within(getDocs(collection(this.db, col)))).docs.map(d => ({ id: d.id, ...d.data() })); }
}
