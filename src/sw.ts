import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

const SHARED_RECEIPT_CACHE_NAME = 'mcv-shared-receipts-v1';
const SHARED_RECEIPT_CACHE_KEY = '/_shared_receipt_file';

interface SwFetchEvent extends Event {
  request: Request;
  respondWith(response: Response | Promise<Response>): void;
}

interface SwGlobalScope {
  skipWaiting(): Promise<void>;
  addEventListener(type: 'fetch', listener: (event: SwFetchEvent) => void): void;
  addEventListener(type: string, listener: (event: Event) => void): void;
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
}

const swSelf = self as unknown as SwGlobalScope;

// Immediately activate updated Service Worker versions
swSelf.skipWaiting();
clientsClaim();

// Workbox precache manifest injected by vite-plugin-pwa during build
precacheAndRoute((self as unknown as SwGlobalScope).__WB_MANIFEST);
cleanupOutdatedCaches();

// SPA navigation fallback (skip /api/* and /share-target)
try {
  const navHandler = createHandlerBoundToURL('/index.html');
  registerRoute(
    new NavigationRoute(navHandler, {
      denylist: [/^\/api\//, /^\/share-target/],
    })
  );
} catch {
  // In dev mode /index.html may not be in precache manifest; safe to ignore
}

// Runtime caching for Google Fonts
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

async function handleShareTargetPost(request: Request): Promise<Response> {
  try {
    const formData = await request.formData();
    const title = String(formData.get('title') || '').trim();
    const text = String(formData.get('text') || '').trim();
    const sharedUrl = String(formData.get('url') || '').trim();

    let sharedFile: File | null = null;
    const directFile = formData.get('receipt');
    if (directFile instanceof File && directFile.size > 0) {
      sharedFile = directFile;
    } else {
      for (const [, value] of formData.entries()) {
        if (value instanceof File && value.size > 0) {
          sharedFile = value;
          break;
        }
      }
    }

    const combinedText = [text, sharedUrl].filter(Boolean).join('\n').trim();
    const cache = await caches.open(SHARED_RECEIPT_CACHE_NAME);

    const headers = new Headers({
      'Content-Type': sharedFile?.type || 'text/plain; charset=utf-8',
      'X-Share-File-Name': encodeURIComponent(sharedFile?.name || 'comprovante-whatsapp.jpg'),
      'X-Share-Text': encodeURIComponent(combinedText),
      'X-Share-Title': encodeURIComponent(title),
      'X-Share-Received-At': new Date().toISOString(),
      'X-Share-Has-File': sharedFile ? '1' : '0',
    });

    const payloadBody = sharedFile ? await sharedFile.arrayBuffer() : '';
    await cache.put(
      SHARED_RECEIPT_CACHE_KEY,
      new Response(payloadBody, {
        status: 200,
        headers,
      })
    );

    return Response.redirect('/?shared_receipt=1', 303);
  } catch (err) {
    console.error('[SW share-target] Erro ao receber comprovante:', err);
    return Response.redirect('/?shared_receipt=error', 303);
  }
}

swSelf.addEventListener('fetch', (event: SwFetchEvent) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(handleShareTargetPost(event.request));
  }
});
