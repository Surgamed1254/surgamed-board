/* SurgaMed CRM app shell. Pages and scripts on the board are always re-checked with the server, so nobody is stuck on an
   old copy after an update (Dec 17, 2026). Data always comes live from Supabase. */
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(() => fetch(e.request)));
});
