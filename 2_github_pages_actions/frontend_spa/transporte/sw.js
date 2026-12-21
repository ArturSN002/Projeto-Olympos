/**
 * Service Worker Dedicado — Portal de Campo do Transporte (Dual-PWA V6.7.0)
 * Escopo restrito a /transporte/ — nunca limpa caches olympos-shell-*.
 */

const CACHE_NAME = 'olympos-transporte-v7.1.2';

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  '../assets/hermes-192.png',
  '../assets/hermes-512.png',
  '../assets/hermes-favicon.svg'
];

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return cache.addAll(SHELL_ASSETS);
    }).then(function() {
      if (!self.registration || !self.registration.active) {
        return self.skipWaiting();
      }
    })
  );
});

self.addEventListener('message', function(event) {
  if (event && event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.map(function(key) {
          if (key !== CACHE_NAME && key.startsWith('olympos-transporte-')) {
            return caches.delete(key);
          }
        })
      );
    }).then(function() {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function(event) {
  const req = event.request;
  if (req.method !== 'GET') {
    return;
  }

  const url = new URL(req.url);
  const isExternalApi =
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('script.google.com') ||
    url.hostname.includes('script.googleusercontent.com') ||
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('drive.google.com') ||
    url.hostname.includes('basemaps.cartocdn.com') ||
    url.hostname.includes('carto.com') ||
    url.hostname.includes('unpkg.com');

  if (isExternalApi) {
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(function() {
        return caches.match('./index.html');
      })
    );
    return;
  }

  if (url.origin === self.location.origin && /\/assets\/[^/]+-[a-zA-Z0-9_-]{6,}\.(js|css)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(function(cached) {
        if (cached) return cached;
        return fetch(req).then(function(networkResponse) {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then(function(cache) {
              cache.put(req, clone);
            });
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function(cachedResponse) {
      const fetchPromise = fetch(req).then(function(networkResponse) {
        if (networkResponse && networkResponse.status === 200) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then(function(cache) {
            cache.put(req, clone);
          });
        }
        return networkResponse;
      }).catch(function() {
        return cachedResponse;
      });
      return cachedResponse || fetchPromise;
    })
  );
});

self.addEventListener('push', function(event) {
  event.waitUntil((async function() {
    let recibo;
    try { recibo = event.data?.json()?.recibo; } catch { /* Alerta sem recibo. */ }
    const reciboValido = typeof recibo === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(recibo);
    await self.registration.showNotification('Transporte Escolar SMEB', {
      body: 'Há uma atualização disponível no Portal do Transporte.',
      icon: '../assets/hermes-favicon.svg',
      badge: '../assets/hermes-favicon.svg',
      ...(reciboValido ? { tag: `transporte-${recibo}` } : {})
    });
    if (reciboValido) {
      await fetch('https://rbwizevjvbvjwtbwwyif.supabase.co/functions/v1/transporte-push', {
        method: 'POST',
        body: JSON.stringify({ action: 'receber', recibo }),
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(5000)
      }).catch(function() {});
    }
  })());
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  const portalUrl = new URL('./', self.registration.scope);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(clientList) {
      for (const client of clientList) {
        const url = new URL(client.url);
        if (url.origin === portalUrl.origin && url.pathname.startsWith(portalUrl.pathname)) return client.focus();
      }
      return self.clients.openWindow(portalUrl.href);
    })
  );
});
