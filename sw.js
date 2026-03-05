// DEUK BI — Service Worker v2.0
// Mise à jour instantanée pour tous les utilisateurs
const CACHE_VERSION = 'deukbi-v2';
const OFFLINE_URL = '/index.html';

const PRECACHE_URLS = [
  '/index.html',
  '/manifest.json',
];

// ===== INSTALLATION — skipWaiting immédiat =====
self.addEventListener('install', event => {
  console.log('[DeukBi SW] Nouvelle version détectée — installation...');
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => {
        // Force l'activation immédiate sans attendre la fermeture des onglets
        return self.skipWaiting();
      })
  );
});

// ===== ACTIVATION — prendre le contrôle immédiatement =====
self.addEventListener('activate', event => {
  console.log('[DeukBi SW] Activation — prise de contrôle immédiate');
  event.waitUntil(
    Promise.all([
      // Supprimer tous les anciens caches
      caches.keys().then(keys =>
        Promise.all(
          keys
            .filter(key => key !== CACHE_VERSION)
            .map(key => {
              console.log('[DeukBi SW] Suppression ancien cache:', key);
              return caches.delete(key);
            })
        )
      ),
      // Prendre le contrôle de tous les onglets/fenêtres ouverts IMMÉDIATEMENT
      self.clients.claim()
    ])
  );

  // Notifier tous les clients qu'une mise à jour est disponible
  self.clients.matchAll({ includeUncontrolled: true }).then(clients => {
    clients.forEach(client => {
      client.postMessage({ type: 'SW_UPDATED', version: CACHE_VERSION });
    });
  });
});

// ===== FETCH =====
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;

  // Ignorer APIs externes
  if (url.origin.includes('supabase.co')) return;
  if (url.origin.includes('anthropic.com')) return;
  if (url.origin.includes('arcgisonline.com')) {
    // Tiles satellite : cache first
    event.respondWith(cacheFirst(request));
    return;
  }

  // Fonts & CDN : cache first
  if (url.origin.includes('fonts.googleapis') ||
      url.origin.includes('fonts.gstatic') ||
      url.origin.includes('cdnjs.cloudflare') ||
      url.origin.includes('jsdelivr.net')) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // App shell : TOUJOURS network first
  event.respondWith(networkFirst(request));
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_VERSION);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return cached || new Response('Hors ligne', { status: 503 });
  }
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_VERSION);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request) || await caches.match('/index.html');
    return cached || new Response('Hors ligne', { status: 503 });
  }
}

// ===== BACKGROUND SYNC =====
self.addEventListener('sync', event => {
  if (event.tag === 'sync-sessions') {
    console.log('[DeukBi SW] Sync sessions hors-ligne...');
  }
});

// ===== NOTIFICATIONS PUSH =====
self.addEventListener('push', event => {
  if (!event.data) return;
  const data = event.data.json();
  self.registration.showNotification(data.title || 'DEUK BI', {
    body: data.body || 'Nouveau message',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    vibrate: [100, 50, 100],
    data: { url: data.url || '/' }
  });
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data.url));
});
