// Lets the app open offline. It checks for a newer version whenever you are online.
// Change the name whenever a file is added, renamed or removed.
const NAME = 'fragrances-v6';
const FILES = [
  './',
  'index.html',
  'css/app.css',
  'js/app.js',
  'js/scents.js',
  'js/taste.js',
  'js/store.js',
  'js/list.js',
  'data/10ml.json',
  'data/open/fragrances.json',
  'data/unchecked.json',
  'manifest.webmanifest',
  'assets/icon-180.png',
  'assets/icon-192.png',
  'assets/icon-512.png',
  ...[0, 1, 2, 3, 4, 5].flatMap((i) => [
    `assets/bottle-${i}.webp`,
    `assets/bottle-${i}-s.webp`,
    `assets/mask-${i}.webp`,
  ]),
];
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(NAME)
      .then((c) => c.addAll(FILES))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((k) => Promise.all(k.filter((n) => n !== NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !u.hostname.startsWith('fonts.')))
    return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) {
          const copy = r.clone();
          e.waitUntil(caches.open(NAME).then((c) => c.put(e.request, copy)));
        }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
