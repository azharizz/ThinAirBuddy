import { createContext, useContext, useSyncExternalStore } from 'react';
import type { App, State } from '../features/app';

export const AppCtx = createContext<App>(null as unknown as App);
export function useApp(): [App, State] {
  const app = useContext(AppCtx);
  const s = useSyncExternalStore(app.subscribe, app.get);
  return [app, s];
}
export const go = (hash: string) => { location.hash = hash; };
export const isDemo = () => !import.meta.env.VITE_FIREBASE_API_KEY;

/** Where the words/answer came from. Every AI output shows one (green = this device, blue = cloud). */
export function Badge({ source }: { source?: string | null }) {
  if (!source) return null;
  const label: Record<string, string> = { device: 'On this device', cloud: 'Cloud', code: 'Rules (code)', form: 'Tap form', template: 'Fixed text' };
  return <span className={`badge ${source}`}>{label[source] ?? source}{isDemo() && (source === 'device' || source === 'cloud') ? ' · demo' : ''}</span>;
}

export function Pika({ mood = 'ok', size = 64 }: { mood?: 'ok' | 'no_higher' | 'go_down' | 'none'; size?: number }) {
  const ring = { ok: '#1E8E4F', no_higher: '#B7791F', go_down: '#C62233', none: '#2B4157' }[mood];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Pika">
      <circle cx="32" cy="32" r="30" fill="#F4F1EA" stroke={ring} strokeWidth="4" />
      <ellipse cx="32" cy="40" rx="15" ry="12" fill="#B88A5A" />
      <circle cx="21" cy="29" r="5.5" fill="#B88A5A" /><circle cx="43" cy="29" r="5.5" fill="#B88A5A" />
      <circle cx="21" cy="29" r="2.6" fill="#E9C9A3" /><circle cx="43" cy="29" r="2.6" fill="#E9C9A3" />
      <circle cx="26.5" cy="38" r="2" fill="#13212E" /><circle cx="37.5" cy="38" r="2" fill="#13212E" />
      <ellipse cx="32" cy="43" rx="2.2" ry="1.4" fill="#7A4E2D" />
      {mood === 'go_down' && <path d="M32 48 v8 M27 52 l5 5 l5 -5" stroke="#C62233" strokeWidth="3" fill="none" strokeLinecap="round" />}
    </svg>
  );
}

/** Read aloud with the phone's own voice (on-device TTS, not AI). */
export function speak(text: string, lang: 'en' | 'es') {
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'es' ? 'es-ES' : 'en-US';
    speechSynthesis.speak(u);
  } catch { /* no TTS */ }
}

export const fmtTime = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const fmtIn = (t: number, now = Date.now()) => {
  const m = Math.round((t - now) / 60000);
  if (m <= 0) return 'now';
  return m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim();
};
export const VERDICT_WORD = { ok: 'OK', no_higher: "Don't go higher", go_down: 'Go down' } as const;
