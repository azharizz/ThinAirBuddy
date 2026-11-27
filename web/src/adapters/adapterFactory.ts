// AdapterFactory: the only place adapters are constructed. Features get ports, never adapters.
import type { Adapters, Env } from '../ports';
import { demoReply } from './demoReply';
import { FakeConnectivity, FakeInference, MemoryStorage, MemorySync } from './fakes';
import { FetchConnectivity, LocalStorage } from './browser';

export async function createAdapters(env: Env): Promise<Adapters & { app?: unknown }> {
  if (env === 'test') return { env, inference: new FakeInference(), sync: new MemorySync(), connectivity: new FakeConnectivity(), storage: new MemoryStorage() };
  if (env === 'demo') return { env, inference: new FakeInference('available', demoReply), sync: new MemorySync(), connectivity: new FetchConnectivity(), storage: new LocalStorage() };
  // Lazy imports keep the Firebase SDK out of the test bundle.
  const { initFirebase } = await import('./firebaseApp');
  const { FirebaseAiLogicInference } = await import('./firebaseAiLogic');
  const { FirestoreSync } = await import('./firestoreSync');
  const { app, db } = initFirebase();
  const inference = new FirebaseAiLogicInference(app);
  return { env, app, inference, prepareDevice: () => inference.prepareDevice(), sync: new FirestoreSync(db), connectivity: new FetchConnectivity(), storage: new LocalStorage() };
}
