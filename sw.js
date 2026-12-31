/* Apex Stockfish Full cache.
 * Keeps the 99 MB WASM locally after the first successful download.
 * Bump CACHE_NAME whenever the Full WASM asset changes.
 */
const CACHE_NAME = 'apex-stockfish-full-v1';

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith('apex-stockfish-full-') && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (!url.pathname.endsWith('/engine/stockfish-19-single.wasm')) return;

  // Register the background cache task while the FetchEvent is still active.
  let finishCacheTask;
  const cacheTask = new Promise(resolve => { finishCacheTask = resolve; });
  event.waitUntil(cacheTask);

  event.respondWith((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) {
        finishCacheTask();
        return cached;
      }

      const response = await fetch(request);
      if (response.ok && response.type === 'basic') {
        // Store a clone in the background without delaying Stockfish's streaming compile.
        cache.put(request, response.clone())
          .catch(error => console.warn('[Apex] Could not persist Stockfish Full WASM cache:', error))
          .finally(finishCacheTask);
      } else {
        finishCacheTask();
      }
      return response;
    } catch (error) {
      finishCacheTask();
      throw error;
    }
  })());
});
