// Firebase bootstrap: App Check (required for AI Logic since Nov 2 2026), silent Anonymous Auth (no login screens),
// Remote Config with bundled defaults (works offline), Firestore with offline persistence. Reused from Nobody Missing.
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, type Firestore } from 'firebase/firestore';
import { fetchAndActivate, getRemoteConfig, getValue } from 'firebase/remote-config';
import defaults from '../../../shared/rules/defaults.json';
import pack from '../../../shared/prompts/pack.json';

const env = import.meta.env;

export function initFirebase(): { app: FirebaseApp; db: Firestore } {
  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET, messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID, appId: env.VITE_FIREBASE_APP_ID,
  });
  // Debug token for development and judges only. Production builds set VITE_APPCHECK_DEBUG=false (.env.production.local).
  if (env.DEV || env.VITE_APPCHECK_DEBUG === 'true') (self as any).FIREBASE_APPCHECK_DEBUG_TOKEN = env.VITE_APPCHECK_DEBUG_TOKEN || true;
  initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_ENTERPRISE_KEY ?? ''), isTokenAutoRefreshEnabled: true });
  const db = initializeFirestore(app, { localCache: persistentLocalCache() });
  signInAnonymously(getAuth(app)).catch(() => { /* offline: retried on next start */ });
  return { app, db };
}

/** Remote Config: in-code defaults first (offline), then fetched values when online. Key-by-key merge. */
export async function loadRemote(app: FirebaseApp): Promise<{ rules: typeof defaults; prompts: Record<string, string> }> {
  const rc = getRemoteConfig(app);
  rc.defaultConfig = { rules: JSON.stringify(defaults), promptPack: JSON.stringify(pack) };
  rc.settings.minimumFetchIntervalMillis = env.DEV ? 0 : 3_600_000;
  try { await fetchAndActivate(rc); } catch { /* offline: defaults */ }
  const parse = <T,>(k: string, fallback: T): T => { try { return JSON.parse(getValue(rc, k).asString()) as T; } catch { return fallback; } };
  const r = parse('rules', defaults);
  return { rules: { ...defaults, ...r, routerPolicy: { ...defaults.routerPolicy, ...r.routerPolicy } }, prompts: { ...pack.tasks, ...parse('promptPack', pack).tasks } };
}
