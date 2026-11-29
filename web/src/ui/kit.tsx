// UI kit (PRODUCT.md §6.19): one line-icon set, one icon + colour per feature, global verdict colours, no emoji.
import qrcode from 'qrcode-generator';
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Verdict } from '../domain/engine';
import type { Lang } from '../domain/templates';
import type { App, Person, State } from '../features/app';

export const AppCtx = createContext<App>(null as unknown as App);
export function useApp(): [App, State] {
  const app = useContext(AppCtx);
  return [app, useSyncExternalStore(app.subscribe, app.get)];
}
export const go = (hash: string) => { location.hash = hash; };
export const isDemo = () => !import.meta.env.VITE_FIREBASE_API_KEY;
export const MASCOT = '/mascot/giraffe.svg';

const P: Record<string, string> = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  map: '<polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  check: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
  thermo: '<path d="M14 14.8V3.5a2.5 2.5 0 0 0-5 0v11.3a4.5 4.5 0 1 0 5 0z"/>',
  signal: '<path d="M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 20V4"/>',
  down: '<circle cx="12" cy="12" r="10"/><polyline points="8 12 12 16 16 12"/><line x1="12" y1="8" x2="12" y2="16"/>',
  nav: '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12" y2="17"/>',
  ok: '<polyline points="20 6 9 17 4 12"/>', x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  wave: '<path d="M2 12c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/>',
  oxy: '<path d="M9.6 4.6A2 2 0 1 1 11 8H2m10.6 11.4A2 2 0 1 0 14 16H2m15.7-8.3A2.5 2.5 0 1 1 19.5 12H2"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  phone: '<rect x="5" y="2" width="14" height="20" rx="3"/><line x1="12" y1="18" x2="12" y2="18"/>',
  laptop: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M1 20h22"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  spark: '<path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/>',
  rows: '<path d="M4 6h9M4 12h6M4 18h9"/><path d="M15 9l3 3-3 3"/><path d="M18 12h3"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="14" y2="17"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  cloud: '<path d="M18 10h-1.3A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
  chip: '<rect x="4" y="4" width="16" height="16" rx="3"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/>',
  qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM21 14v.01M14 21h.01M17 21h4v-4"/>',
  mountain: '<path d="M3 20 10 7l4 7 3-4 5 10z"/>', chev: '<polyline points="9 18 15 12 9 6"/>', back: '<polyline points="15 18 9 12 15 6"/>',
  tap: '<path d="M12 2v4M4.9 4.9l2.8 2.8M2 12h4"/><path d="M11 11l9 3-4 2-2 4z"/>', bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  headache: '<circle cx="12" cy="14" r="7"/><path d="M12 2v3M5.5 4.5l2 2M18.5 4.5l-2 2M9.5 13h.01M14.5 13h.01M10 17h4"/>',
  nausea: '<path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z"/><path d="M9 15c1-1 2 1 3 0s2 1 3 0"/>',
  fatigue: '<rect x="2" y="7" width="17" height="10" rx="2"/><line x1="22" y1="11" x2="22" y2="13"/><line x1="5.5" y1="10.5" x2="5.5" y2="13.5"/>',
  dizzy: '<path d="M12 12a1.5 1.5 0 1 1 1.5-1.5 3.5 3.5 0 1 1-3.5-3.5 5.5 5.5 0 1 1-5.5 5.5"/>',
  hike: '<circle cx="12" cy="4" r="2"/><path d="M12 7l-2 6 3 3v5M10 13l-3 8M12 9l4 3M17 11l1.5 10"/>',
  car: '<path d="M3 13l2-5a2 2 0 0 1 2-1h10a2 2 0 0 1 2 1l2 5v4a1 1 0 0 1-1 1h-1a2 2 0 0 1-4 0H9a2 2 0 0 1-4 0H4a1 1 0 0 1-1-1z"/><line x1="3" y1="13" x2="21" y2="13"/>',
  cable: '<path d="M2 5l20-3M12 3.5V7"/><rect x="5" y="7" width="14" height="13" rx="3"/><line x1="5" y1="13" x2="19" y2="13"/><line x1="12" y1="7" x2="12" y2="13"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
  stop: '<polygon points="7.9 2 16.1 2 22 7.9 22 16.1 16.1 22 7.9 22 2 16.1 2 7.9"/><line x1="8" y1="12" x2="16" y2="12"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>', pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/>', minus: '<line x1="5" y1="12" x2="19" y2="12"/>',
  pin: '<path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>', aid: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/>',
  speaker: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
};
export function Ic({ n, s = 18, w = 2.2 }: { n: string; s?: number; w?: number }) {
  return <svg className="ic" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: P[n] ?? '' }} />;
}
export const Tile = ({ n, c, sm }: { n: string; c: string; sm?: boolean }) => <span className={`tile ${c} ${sm ? 'sm' : ''}`}><Ic n={n} s={sm ? 15 : 18} /></span>;
export function Hd({ n, c, title, sub, right }: { n: string; c: string; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return <div className="hd"><Tile n={n} c={c} /><div className="grow"><div className="tt">{title}</div>{sub && <div className="ss">{sub}</div>}</div>{right && <div className="r">{right}</div>}</div>;
}

/** Where an output came from. green = this device, blue = cloud, grey = fixed code / tap form. */
export function Badge({ source, short }: { source?: string | null; short?: boolean }) {
  if (!source) return null;
  const cls = source === 'device' ? 'dev' : source === 'cloud' ? 'cloud' : 'code';
  const label: Record<string, string> = { device: short ? 'AI' : 'on-device AI', cloud: short ? 'cloud' : 'cloud AI', code: 'fixed code', form: 'tap form', template: 'fixed text', route: 'route', manual: 'typed', lookup: 'place search', map: 'map: check it', gps: 'GPS' };
  return <span className={`badge ${cls}`}>{label[source] ?? source}</span>;
}

// Person colours: white initials stay readable (>= 4.5:1), and no pure red/green/amber so a person never looks like a verdict.
const PCOL = ['#3b5b86', '#b5523a', '#1d7f78', '#8a5426', '#5d5aa8', '#2d6c99', '#6a7a2a'];
export const personColor = (s: State, p: Person) => PCOL[Math.max(0, s.people.findIndex(x => x.id === p.id)) % PCOL.length];
export function Av({ p, v, s = 40 }: { p: Person; v?: Verdict | 'none'; s?: number }) {
  const [, st] = useApp();
  return <span className={`av ${v ?? 'none'}`} style={{ width: s, height: s, background: personColor(st, p), fontSize: Math.round(s * .42) }}>{p.name[0]?.toUpperCase()}</span>;
}
const scoreCol = (t: number) => (t >= 10 ? 'var(--r)' : t >= 3 ? 'var(--a)' : 'var(--g)');
export function Spark({ totals }: { totals: number[] }) {
  return <span className="spark">{totals.slice(-8).map((t, i) => <i key={i} style={{ height: 4 + t * 1.2, background: scoreCol(t) }} />)}</span>;
}
export { scoreCol };

export function Qr({ text, size = 160 }: { text: string; size?: number }) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), c = size / (n + 2), rects: string[] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) rects.push(`M${((x + 1) * c).toFixed(2)} ${((y + 1) * c).toFixed(2)}h${c.toFixed(2)}v${c.toFixed(2)}h-${c.toFixed(2)}z`);
  return <span className="qr"><svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code"><rect width={size} height={size} fill="#fff" /><path d={rects.join('')} fill="#101624" /></svg></span>;
}

// ---- sheets, toasts, notifications (one of each at a time) ----
type UiState = { sheet: ReactNode | null; toast: string | null; notif: ReactNode | null };
let ui: UiState = { sheet: null, toast: null, notif: null };
const uiSubs = new Set<() => void>();
const setUi = (p: Partial<UiState>) => { ui = { ...ui, ...p }; uiSubs.forEach(f => f()); };
const useUi = () => useSyncExternalStore(f => { uiSubs.add(f); return () => { uiSubs.delete(f); }; }, () => ui);
export const sheet = (n: ReactNode | null) => setUi({ sheet: n, toast: null });
let tt: ReturnType<typeof setTimeout> | undefined;
export const toast = (t: string) => { clearTimeout(tt); setUi({ toast: t }); tt = setTimeout(() => setUi({ toast: null }), 4500); };
export const notif = (n: ReactNode | null) => setUi({ notif: n });
export function Overlays() {
  const u = useUi();
  return <>
    {u.notif && <div className="notif" style={{ display: 'block' }}>{u.notif}</div>}
    {u.sheet && <div className="overlay" style={{ display: 'flex' }} onClick={e => e.target === e.currentTarget && sheet(null)}><div className="box">{u.sheet}</div></div>}
    {u.toast && <div className="toast" style={{ display: 'block' }} onClick={() => setUi({ toast: null })}>{u.toast}</div>}
  </>;
}

/** Read aloud with the phone's own voice (on-device text-to-speech, not AI). */
export function speak(text: string, lang: Lang) {
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = lang === 'es' ? 'es-ES' : 'en-US'; speechSynthesis.speak(u); } catch { toast('Read-aloud is not available on this device.'); }
}

/** On-device speech-to-text where the browser offers it (Chrome `processLocally`); text box otherwise. Not AI. */
export function useSpeech(lang: Lang, onText: (t: string) => void) {
  const [on, setOn] = useState(false);
  const [rec, setRec] = useState<any>(null);
  const SR = (globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition;
  useEffect(() => () => rec?.abort?.(), [rec]);
  function start() {
    if (!SR) { toast('Voice input is not available here: type their words instead.'); return; }
    const r = new SR();
    r.lang = lang === 'es' ? 'es-ES' : 'en-US'; r.interimResults = false; r.maxAlternatives = 1;
    if ('processLocally' in r) r.processLocally = true; // on-device recognition (no audio leaves the device)
    r.onresult = (e: any) => onText(Array.from(e.results).map((x: any) => x[0].transcript).join(' '));
    r.onerror = (e: any) => { setOn(false); if (e.error === 'language-not-supported' || e.error === 'network') toast('On-device voice is not ready for this language: type their words instead.'); };
    r.onend = () => setOn(false);
    try { r.start(); setOn(true); setRec(r); } catch { setOn(false); }
  }
  const stop = () => { rec?.stop?.(); setOn(false); };
  return { on, start, stop, supported: !!SR };
}

export const hhmm = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const hm = (m: number) => { m = Math.max(0, Math.round(m)); return (m >= 60 ? `${Math.floor(m / 60)} h ` : '') + `${m % 60} min`; };
export const ago = (t: number, now = Date.now()) => { const m = (now - t) / 60_000; return m >= 1440 ? `${Math.round(m / 1440)} day${m >= 2880 ? 's' : ''} ago` : m < 1 ? 'just now' : `${hm(m)} ago`; };
export const km = (m: number | null | undefined) => (m == null ? '?' : m.toLocaleString('en'));
export const first = (n: string) => n.split(' ')[0];
export const VERDICT = { ok: 'OK to continue', no_higher: "Don't go higher", go_down: 'Go down now' } as const;

/** One GPS reading into the app. Altitude only when the device measured it (altitudeAccuracy set): Wi-Fi/IP location
 *  reports 0 or nothing, and a fake 0 m would wreck the sleeping-altitude rules. Ignored while the simulator drives GPS. */
export const takeFix = (app: App, g: GeolocationPosition) => {
  if (localStorage.getItem('tab:sim:gps') === '1') return;
  app.recordPosition({ lat: g.coords.latitude, lng: g.coords.longitude, alt: g.coords.altitudeAccuracy != null ? g.coords.altitude : null, acc: g.coords.accuracy, at: app.now() });
};
export type GpsPerm = 'granted' | 'denied' | 'prompt' | 'none';
/** Location permission, live: asks once on tap (the browser's own prompt). */
export function useGps(app: App) {
  const [perm, setPerm] = useState<GpsPerm>(navigator.geolocation ? 'prompt' : 'none');
  useEffect(() => {
    let st: PermissionStatus | null = null;
    void navigator.permissions?.query({ name: 'geolocation' }).then(p => { st = p; setPerm(p.state as GpsPerm); p.onchange = () => setPerm(p.state as GpsPerm); }).catch(() => {});
    return () => { if (st) st.onchange = null; };
  }, []);
  const ask = () => navigator.geolocation?.getCurrentPosition(g => { setPerm('granted'); takeFix(app, g); }, e => { if (e.code === e.PERMISSION_DENIED) setPerm('denied'); toast(e.code === e.PERMISSION_DENIED ? 'Location is blocked. Allow it in the browser\'s site settings.' : 'No GPS fix yet. Try outside or near a window.'); }, { enableHighAccuracy: true, timeout: 20_000 });
  return { perm, ask };
}

/** "score 5/12", or "red flag" when a red flag stopped the check before any score. */
export const scoreText = (c: { total: number; unscored?: boolean }) => c.unscored ? 'red flag, not scored' : `score ${c.total}/12`;
/** Score history for sparklines: red-flag checks have no score, so they are left out. */
export const totals = (cs: { total: number; unscored?: boolean }[]) => cs.filter(c => !c.unscored).map(c => c.total);
