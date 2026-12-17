/* SurgaMed CRM app shell. Always uses the network so data is never stale; needed so the board can be installed as an app. */
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
