// Opens the app without a connection, and shows wicket alerts while it is closed.
//
// It keeps pages and their files, never scores. The page saves the match it is showing by itself,
// with the time of its last ball, so an old score can never be taken for a live one.

const CACHE = 'krikbuzz-1';
/** Where the brand name leads without a connection, because the list of matches needs one. */
const MATCH = '/match/demo';
/** Next puts a hash of the contents in these names, so a file that is kept is never out of date. */
const FILES = '/_next/static/';
/** A phone in a tunnel can wait a minute for an answer that never comes. */
const SLOW_MS = 3_000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

/** A page sends its address and the files it is made of. It hears back once all of it is kept. */
self.addEventListener('message', (event) => {
  const keep = async ({ page, files }) => {
    const cache = await caches.open(CACHE);
    await cache.addAll([page, ...files]);
    event.source.postMessage('kept');
  };
  event.waitUntil(keep(event.data));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  if (request.mode === 'navigate') event.respondWith(openPage(event, pathname));
  else if (pathname.startsWith(FILES)) event.respondWith(openFile(request));
});

/** The newest page if it comes in time, or else the one we kept. */
async function openPage(event, pathname) {
  const fresh = fetch(event.request);
  const cache = await caches.open(CACHE);
  const save = (page) => page.ok && cache.put(pathname, page.clone());
  event.waitUntil(fresh.then(save, () => undefined));

  const kept = await cache.match(pathname, { ignoreVary: true });
  if (!kept) {
    return fresh.catch(async (err) => {
      if (pathname !== MATCH && (await cache.match(MATCH))) return Response.redirect(MATCH);
      throw err;
    });
  }
  const tooSlow = new Promise((resolve) => setTimeout(resolve, SLOW_MS, kept));
  return Promise.race([fresh, tooSlow]).catch(() => kept);
}

async function openFile(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(request, { ignoreVary: true });
  if (kept) return kept;
  const file = await fetch(request);
  if (file.ok) await cache.put(request, file.clone());
  return file;
}

/** The server has already written the words: see `push/alerts.ts`. */
self.addEventListener('push', (event) => {
  const { title, body, tag, url } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      // a new wicket takes the place of the one before it, and still makes a sound
      tag,
      renotify: true,
      icon: '/icons/192.png',
      badge: '/icons/badge.png',
      data: url,
    }),
  );
});

/** Back to the match if it is open in a tab, or else open it. */
self.addEventListener('notificationclick', (event) => {
  const { notification } = event;
  notification.close();
  const goThere = async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find(({ url }) => new URL(url).pathname === notification.data);
    return tab ? tab.focus() : self.clients.openWindow(notification.data);
  };
  event.waitUntil(goThere());
});
