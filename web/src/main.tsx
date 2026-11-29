// Startup: adapters -> Remote Config -> app -> warm Nano -> GPS track -> outbox loop -> local reminders -> render.
import { createRoot } from 'react-dom/client';
import { createAdapters } from './adapters/adapterFactory';
import { createApp } from './features/app';
import { dueNow } from './features/today';
import type { Env } from './ports';
import * as sim from './features/sim';
const { simNow } = sim;
import { App } from './ui/App';
import { Sim } from './ui/Sim';
import { AppCtx } from './ui/kit';
import './ui/styles.css';

const env: Env = import.meta.env.VITE_FIREBASE_API_KEY ? 'prod' : 'demo';
const adapters = await createAdapters(env);
let remote: { rules?: any; prompts?: Record<string, string> } = {};
if (env === 'prod') {
  const { loadRemote } = await import('./adapters/firebaseApp');
  remote = await loadRemote((adapters as any).app);
}
const app = createApp(adapters, remote.rules, remote.prompts, simNow); // real time unless the simulator moves the clock
if (import.meta.env.DEV) (window as any).tab = app;
// Several tabs of this browser share one saved phone state: take the other tab's writes instead of overwriting them.
addEventListener('storage', e => { if (e.key === 'tab:state3' && e.newValue) try { app.adopt(JSON.parse(e.newValue)); } catch { /* ignore */ } });
// A tab opened on a follow link is a follower's screen, not the group phone: no GPS, outbox or reminders there.
const phone = !location.hash.startsWith('#/follow');

// Warm Gemini Nano at app open so the first check is fast (7.8 s cold, measured). No user data.
void app.checkDevice().then(() => app.router.warm());

// GPS track (automatic, works with no signal): the app keeps a point every 25 m or 2 min. Browsers can't read the
// cell signal level, so on the web "data worked here" comes from real outbox successes only.
if (phone) navigator.geolocation?.watchPosition(
  // Altitude only when the device measured it (altitudeAccuracy set): Wi-Fi/IP location reports 0 or nothing, and a fake 0 m
  // would wreck the sleeping-altitude rules. No altitude = the app uses today's plan place. Paused while the simulator drives GPS.
  g => { if (!sim.gpsSimulated()) app.recordPosition({ lat: g.coords.latitude, lng: g.coords.longitude, alt: g.coords.altitudeAccuracy != null ? g.coords.altitude : null, acc: g.coords.accuracy, at: app.now() }); },
  () => { /* GPS off or denied: the app still works from the plan */ }, { enableHighAccuracy: true, maximumAge: 60_000 });

// Outbox: automatic. Try every 30 s and whenever the browser thinks it is back online (the real check decides).
const tick = () => { void app.syncNow(); };
if (phone) { tick(); setInterval(tick, 30_000); addEventListener('online', tick); }

// Local reminders (F5): morning check, evening check on arrival, night re-check, 30-min descent re-check.
// Each one says why. No internet needed. Notifications need the person's permission (asked on the first tap).
const told = new Set<string>();
addEventListener('pointerdown', () => { if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); }, { once: true });
if (phone) setInterval(() => {
  for (const d of dueNow(app)) {
    if (told.has(d.key)) continue;
    told.add(d.key);
    navigator.vibrate?.([400, 200, 400]);
    const who = d.person?.name.split(' ')[0] ?? '';
    const title = { descent: `Re-check ${who} now`, night: `Re-check ${who} now`, evening: `Evening check: ${who}`, morning: `Morning check: ${who}`, in_person: `Check ${who} in person` }[d.kind];
    try { if (Notification.permission === 'granted') new Notification(`Thin Air Buddy · ${title}`, { body: d.why, tag: d.key, icon: '/mascot/giraffe.svg' }); } catch { /* no notifications */ }
  }
}, 20_000);

createRoot(document.getElementById('root')!).render(<AppCtx.Provider value={app}><App /><Sim /></AppCtx.Provider>);
