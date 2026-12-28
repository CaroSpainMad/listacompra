'use strict';
/* Service worker: la app funciona sin conexión.
   - Archivos de la app: red primero y SIEMPRE revalidando con el servidor (cache: 'no-cache'), para no mezclar
     archivos nuevos con copias viejas del navegador; caché si no hay conexión.
   - Motor OCR (jsdelivr): caché al primer uso, para no volver a descargarlo.
   Sube VERSION cuando cambies archivos para forzar la actualización. */
const VERSION = 'v1.10.1';
const APP_CACHE = 'listacompra-app-' + VERSION;
const CDN_CACHE = 'listacompra-cdn-v1';
const SHELL = [
  './', 'index.html', 'styles.css', 'data.js', 'app.js', 'tools.js',
  'manifest.webmanifest', 'fonts/atkinson.woff2', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-48.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(APP_CACHE)
      .then(c => Promise.all(SHELL.map(u => fetch(u, { cache: 'reload' }).then(r => { if (!r.ok) throw new Error(u); return c.put(u, r); }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('listacompra-app-') && k !== APP_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Motor/idioma OCR desde jsdelivr: caché primero
  if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(
      caches.open(CDN_CACHE).then(async cache => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // Solo gestionamos nuestro propio origen; APIs externas (Open Food Facts…) van directas
  if (url.origin !== self.location.origin) return;

  e.respondWith((async () => {
    const cache = await caches.open(APP_CACHE);
    try {
      const res = await Promise.race([fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }), timeout(4000)]);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch (_) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return (await cache.match('index.html')) || (await cache.match('./'));
      return Response.error();
    }
  })());
});
