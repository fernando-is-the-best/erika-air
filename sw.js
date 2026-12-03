// Delta Proxy (Delta Offline): saves the website on this device so the games open with no internet.
// The first visit with internet saves every game page and the code it needs (three.js, the access system, fonts).
// After that, pages come from the internet when it works (so updates still arrive) and from the saved copy when it doesn't.
// Change VERSION to make every device save a fresh copy of the core files.
const VERSION = 'erika-offline-v15';
const CORE = ['./', 'index.html', 'neo.css', 'gate.js', 'sound.js', 'photo.js', 'firebase-config.js', 'offline.js', 'intro.js', 'garage.js', 'garage-data.js', 'daily.js', 'howto.js', 'replay.js', 'manifest.webmanifest', 'icon-delta-192.png', 'icon-delta-512.png'];
const GAMES = ['air.html', 'gp.html', 'moto.html', 'boat.html', 'kart.html', 'train.html', 'rocket.html'];
const LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js',
];
// other websites whose files never change once published: saved the first time they are used
const SAVE_FROM = ['cdnjs.cloudflare.com', 'www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'];

async function save(cache, url) {
  try {
    const res = await fetch(new Request(url, { mode: /^https?:/.test(url) ? 'cors' : 'same-origin', cache: 'reload' }));
    if (res.ok) { await cache.put(url, res.clone()); return res; }
  } catch (e) { /* no internet or blocked: try again next visit */ }
  return null;
}

// the fonts each page asks Google for, and the font files inside them
async function saveFonts(cache) {
  const css = new Set();
  for (const page of ['index.html', ...GAMES]) {
    const res = await cache.match(page); if (!res) continue;
    const text = await res.text();
    for (const m of text.matchAll(/href="(https:\/\/fonts\.googleapis\.com\/css2\?[^"]+)"/g)) css.add(m[1].replace(/&amp;/g, '&'));
  }
  for (const url of css) {
    const res = await save(cache, url); if (!res) continue;
    const files = [...(await res.text()).matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]);
    await Promise.all(files.map((f) => cache.match(f).then((hit) => hit || save(cache, f))));
  }
}

async function saveAll() {
  const cache = await caches.open(VERSION);
  await Promise.all(CORE.concat(LIBS).map((u) => save(cache, u)));
  for (const g of GAMES) await save(cache, g);   // one at a time: they are big
  await saveFonts(cache);
}

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(saveAll()); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('erika-offline-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// the home page can ask to save everything again (the "Save again" button)
self.addEventListener('message', (e) => { if (e.data === 'save-all') e.waitUntil(saveAll().then(() => e.source && e.source.postMessage('saved'))); });

// with a slow connection, don't wait forever: after this long the saved copy is used
const WAIT = 6000;
function timeout(ms) { return new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms)); }

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const mine = url.origin === self.location.origin;
  if (mine && /\.(mp3|m4a|ogg|wav)$/i.test(url.pathname)) return;   // songs stream straight from the internet
  if (mine) { e.respondWith(fromMine(req, url)); return; }
  if (SAVE_FROM.includes(url.hostname)) e.respondWith(fromSaved(req));
  // everything else (the access server, online races) goes to the internet as normal
});

// Delta's own pages and files: the newest copy from the internet, else the saved one
async function fromMine(req, url) {
  const cache = await caches.open(VERSION);
  const key = url.pathname.endsWith('/') ? './' : url.pathname.split('/').pop();
  const saved = () => cache.match(key, { ignoreSearch: true }).then((r) => r || cache.match(req, { ignoreSearch: true }));
  if (self.navigator && self.navigator.onLine === false) {
    const r = await saved(); if (r) return r;
  }
  try {
    const res = await Promise.race([fetch(req), timeout(WAIT)]);
    if (res.ok && (CORE.includes(key) || GAMES.includes(key))) cache.put(key, res.clone());
    return res;
  } catch (err) {
    const r = await saved(); if (r) return r;
    if (req.mode === 'navigate') { const home = await cache.match('index.html'); if (home) return home; }
    return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }
}

// libraries and fonts never change at the same address: use the saved copy, and save new ones the first time
async function fromSaved(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok || res.type === 'opaque') cache.put(req.url, res.clone());
    return res;
  } catch (err) {
    return new Response('', { status: 503 });
  }
}
