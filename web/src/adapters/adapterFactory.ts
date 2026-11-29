// AdapterFactory: the only place adapters are constructed. Features get ports, never adapters.
import type { Adapters, Env } from '../ports';
import { FakeConnectivity, FakeGeo, FakeInference, MemoryStorage, MemorySync } from './fakes';
import { OpenMeteoGeo } from './openMeteo';
import { FetchConnectivity, LocalStorage, LocalSync, NoInference } from './browser';

export async function createAdapters(env: Env): Promise<Adapters & { app?: unknown }> {
  if (env === 'test') return { env, inference: new FakeInference(), sync: new MemorySync(), connectivity: new FakeConnectivity(), storage: new MemoryStorage(), geo: new FakeGeo() };
  if (env === 'demo') return { env, inference: new NoInference(), sync: new LocalSync(), connectivity: new FetchConnectivity(), storage: new LocalStorage(), geo: new OpenMeteoGeo() };
  // Lazy imports keep the Firebase SDK out of the test bundle.
  const { initFirebase } = await import('./firebaseApp');
  const { FirebaseAiLogicInference } = await import('./firebaseAiLogic');
  const { FirestoreSync } = await import('./firestoreSync');
  const { app, db } = initFirebase();
  const inference = new FirebaseAiLogicInference(app);
  return { env, app, inference, prepareDevice: () => inference.prepareDevice(), sync: new FirestoreSync(db), connectivity: new FetchConnectivity(), storage: new LocalStorage(), geo: new OpenMeteoGeo() };
}
