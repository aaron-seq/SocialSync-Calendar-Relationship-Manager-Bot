// Bumping the name makes the activate handler delete older SocialSync caches.
const CACHE_PREFIX = 'socialsync-';
const CACHE_NAME = `${CACHE_PREFIX}v3`;
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(ASSETS_TO_CACHE);
    // The first visit loads the script and styles before this worker is in
    // control. Without them the cached page would be blank offline.
    const html = await (await cache.match('/')).text();
    await cache.addAll([...html.matchAll(/"(\/assets\/[^"]+)"/g)].map((match) => match[1]));
    await self.skipWaiting();
  })());
});

// Only app files are cached: any other same-origin response (an API, an auth
// callback) may hold personal data. Every navigation is an app-shell route.
function isCacheable(request, response) {
  return response.ok
    && response.type === 'basic'
    && !response.redirected
    && !/no-store/i.test(response.headers.get('Cache-Control'))
    && (request.mode === 'navigate'
      || /^\/(assets\/.+|manifest\.json|icon-\d+\.png)$/.test(new URL(request.url).pathname));
}

self.addEventListener('fetch', (event) => {
  // Network first, falling back to cache. Cross-origin requests (Supabase, Groq)
  // hold personal data and are left to the browser untouched.
  if (event.request.method !== 'GET') return;
  if (new URL(event.request.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (isCacheable(event.request, response)) {
          const responseClone = response.clone();
          event.waitUntil(
            caches.open(CACHE_NAME)
              .then((cache) => cache.put(event.request, responseClone))
              .catch(() => {}) // Best effort: the page already has its response.
          );
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        // Deep links such as /contacts are rendered by the shell cached at '/'.
        return cached || (event.request.mode === 'navigate' ? caches.match('/') : undefined);
      })
  );
});

self.addEventListener('activate', (event) => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((cacheName) => cacheName.startsWith(CACHE_PREFIX) && cacheWhitelist.indexOf(cacheName) === -1)
          .map((cacheName) => caches.delete(cacheName))
      );
    }).then(() => self.clients.claim())
  );
});

// Handle Push Notifications
self.addEventListener('push', function(event) {
  if (event.data) {
    let data;
    try {
      data = event.data.json();
    } catch {
      data = event.data.text();
    }
    // Plain text, or JSON that is only a string, number or null.
    if (data === null || typeof data !== 'object') data = { body: String(data ?? '') };

    const trimmedTitle = typeof data.title === 'string' ? data.title.trim() : '';
    const title = trimmedTitle ? trimmedTitle.slice(0, 100) : 'SocialSync';
    const body = data.body === undefined ? undefined : typeof data.body === 'string' ? data.body.slice(0, 300) : '';
    const safeIcon = typeof data.icon === 'string'
      && data.icon.length <= 256
      && /^\/(?![/\\])[\x21-\x7e]*$/.test(data.icon)
      ? data.icon
      : '/icon-192.png';

    const options = {
      body,
      // Same-origin printable ASCII paths only. "//host", "/\host", control
      // chars, spaces, and non-ASCII lookalikes are replaced with the default.
      icon: safeIcon,
      badge: '/icon-192.png',
      vibrate: [100, 50, 100],
      data: {
        dateOfArrival: Date.now(),
        primaryKey: '2'
      }
    };
    event.waitUntil(
      self.registration.showNotification(title, options)
    );
  }
});
