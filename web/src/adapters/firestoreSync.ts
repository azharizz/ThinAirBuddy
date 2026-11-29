import { collection, doc, getDoc, getDocs, setDoc, type Firestore } from 'firebase/firestore';
import type { SyncPort } from '../ports';

/** Firestore adapter. Writes are idempotent (doc id = job id), so retries are safe. Reused from Nobody Missing. */
export class FirestoreSync implements SyncPort {
  constructor(private db: Firestore) {}
  async put(path: string, data: object) { await setDoc(doc(this.db, path), data, { merge: true }); }
  async get(path: string) { const d = await getDoc(doc(this.db, path)); return d.exists() ? { id: d.id, ...d.data() } : null; }
  async list(col: string) { return (await getDocs(collection(this.db, col))).docs.map(d => ({ id: d.id, ...d.data() })); }
}
