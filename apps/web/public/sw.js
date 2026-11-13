/* global self, caches */
/*
 * Digimart 360 service worker (ADR-0023).
 *
 * Deliberately small and safe:
 *  - Hashed build assets (/_next/static) are cached for good: their URLs change with content.
 *  - When a page cannot be fetched, the visitor sees /offline instead of the browser's error.
 *  - Nothing else is cached. Pages are personal (signed-in header, language, currency), and API,
 *    login, dashboard and message routes are never stored or answered from a cache.
 * Bump VERSION to drop old caches.
 */
const VERSION = 'v1';
const STATIC_CACHE = `dm-static-${VERSION}`;
const OFFLINE_CACHE = `dm-offline-${VERSION}`;
const OFFLINE_URL = '/offline';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE && key !== OFFLINE_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      }),
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(OFFLINE_CACHE);
        return (await cache.match(OFFLINE_URL)) ?? Response.error();
      }),
    );
  }
});
