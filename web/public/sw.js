// Offline shell: network-first for same-origin GETs, cache fallback, so the app opens with no signal (airplane mode).
const CACHE = 'tab-v4';
// Note: Cache Storage 'tab-maps-*' holds downloaded map areas; never deleted here.
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['/', '/index.html', '/mascot/giraffe.svg', '/mascot/icon.svg', '/manifest.webmanifest']))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && !k.startsWith('tab-maps')).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/maps/') || e.request.headers.has('range')) return; // map files: range reads + their own offline copy (features/maps.ts)
  e.respondWith(caches.open(CACHE).then(async c => {
    try { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; }
    catch { return (await c.match(e.request)) ?? (await c.match('/index.html')); }
  }));
});
