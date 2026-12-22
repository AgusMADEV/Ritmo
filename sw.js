// Service worker de Ritmo: guarda la app para que funcione sin conexión.
// Cambia VERSION en cada despliegue para que los móviles descarguen la versión nueva.
const VERSION = 'ritmo-v11';
const APP = [
  './',
  'index.html',
  'css/styles.css',
  'css/glass.css',
  'js/config.js',
  'js/cloud.js',
  'js/app.js',
  'js/vendor/supabase.js',
  'manifest.webmanifest',
  'icons/favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(APP)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;
  const fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!sameOrigin && !fonts) return;

  // Red primero para la app (así ves los cambios), caché si no hay conexión.
  // Caché primero para las fuentes, que no cambian.
  e.respondWith(
    fonts
      ? caches.match(req).then((hit) => hit || fetch(req).then((res) => put(req, res)))
      : fetch(req).then((res) => put(req, res)).catch(() => caches.match(req, { ignoreSearch: true }))
  );
});

function put(req, res) {
  if (res && (res.ok || res.type === 'opaque')) {
    const copy = res.clone();
    caches.open(VERSION).then((c) => c.put(req, copy));
  }
  return res;
}
