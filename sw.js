// ANAS PL offline worker
const CACHE = 'anaspl-v1';
const KITCACHE = 'anaspl-kits-v1';   // the club shirts from the official game's image server, kept after their first load
const KITS = 'https://fantasy.premierleague.com/dist/img/shirts/';
const SHELL = ['index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const isApp = (u) => u.pathname.endsWith('/app.bin');
async function keepApp(c, url, res) {
  await c.put(url, res);
  for (const k of await c.keys()) if (isApp(new URL(k.url)) && k.url !== url) await c.delete(k);
}
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await c.addAll(SHELL.map((u) => new Request(u, {cache: 'reload'})));
  // the app file of the page just kept, so the next open works offline too
  const page = await (await c.match('index.html')).text();
  const m = page.match(/BUILD = '([0-9a-f]{12})'/);
  if (m) {
    const url = new URL('app.bin?v=' + m[1], self.registration.scope).href;
    const res = await fetch(url, {cache: 'reload'});
    if (res.ok) await keepApp(c, url, res);
  }
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE && k !== KITCACHE) await caches.delete(k);
  await self.clients.claim();
})()));
const slow = (ms) => new Promise((resolve) => setTimeout(() => resolve(null), ms));
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method === 'GET' && req.url.startsWith(KITS)) {
    e.respondWith((async () => {
      const kc = await caches.open(KITCACHE);
      const kept = await kc.match(req.url);
      if (kept) return kept;
      const r = await fetch(req);
      e.waitUntil(kc.put(req.url, r.clone()).catch(() => null));
      return r;
    })());
    return;
  }
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope);
  if (req.mode === 'navigate' || url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html') {
    // the phone's copy is written while the page is already on its way: opening does not wait for the disk
    const net = fetch(url.pathname, {cache: 'no-cache'}).then((r) => {
      if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put('index.html', copy)).catch(() => null)); }
      return r;
    });
    e.waitUntil(net.catch(() => null));
    e.respondWith((async () => {
      const fast = await Promise.race([net.catch(() => null), slow(2500)]);
      if (fast && fast.ok) return fast;
      const kept = await caches.match('index.html');
      return kept || net;
    })());
    return;
  }
  if (isApp(url)) {
    // a new build's app file comes from the network; when that fails, is refused or does not answer within 4 s, the app
    // opens on the newest file kept here, and the new one is kept for the next time when it does come. That older file
    // says what it is, in a header (2 Jan): the page then goes on looking for its own, and loads again once it comes
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const kept = await c.match(req.url);
      if (kept) return kept;
      const net = fetch(req.url, {cache: 'no-cache'}).then((r) => {
        if (r.ok) e.waitUntil(keepApp(c, req.url, r.clone()));
        return r;
      });
      e.waitUntil(net.catch(() => null));
      const r = await Promise.race([net.catch(() => null), slow(4000)]);
      if (r && r.ok) return r;
      for (const k of await c.keys()) if (isApp(new URL(k.url))) return new Response(await (await c.match(k)).blob(), {headers: {'x-anaspl-kept': '1'}});
      return r || net;
    })());
    return;
  }
  e.respondWith(caches.match(req, {ignoreSearch: true}).then((kept) => kept || fetch(req)));
});
