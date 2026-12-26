// Shows the "Time's up" notification, and lets the timer open without a connection.
// It doesn't count down: browsers stop a service worker after a few seconds. The server's message wakes it.

const CACHE = 'pwa_timer_app';
const ACCOUNT = new URL('../account/account.js', self.location).href;
const FILES = ['./', ACCOUNT, 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// The network comes first, so an update shows up straight away.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !(e.request.url.startsWith(self.registration.scope) || e.request.url === ACCOUNT)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(e.request);
      if (fresh.ok) e.waitUntil(cache.put(e.request, fresh.clone()));
      return fresh;
    } catch (error) {
      const saved = await cache.match(e.request, { ignoreSearch: true });
      if (saved) return saved;
      throw error;
    }
  })());
});

// Always shows something, because phones cut off an app that gets messages silently.
self.addEventListener('push', (e) => e.waitUntil(Promise.all([
  self.registration.showNotification('Time’s up', { body: 'Your timer has finished.', icon: 'icon-192.png', tag: 'pwa_timer_app' }),
  self.navigator.setAppBadge?.(1).catch(() => {}),
])));

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: 'window' });
    return pages.length ? pages[0].focus() : self.clients.openWindow('./');
  })());
});
