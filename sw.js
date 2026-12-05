// AHGPC Club App — works with no signal. Pages and tools are kept on the phone; map pieces and data have their own stores.
// Change VERSION whenever any file changes so phones pick up the new copy.
const VERSION = 'ahgpc-app-1.6.0';
const SHELL = [
  './',
  'index.html',
  'map.html',
  'maintenance.html',
  'committee.html',
  'workday.html',
  'activity.html',
  'js/activity.js',
  'js/ping.js',
  'seen.html',
  'css/app.css',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'assets/logo.png',
  'assets/pack_base.pdf',
  'assets/pack_stamps.pdf',
  'assets/SMP-00.pdf',
  'assets/TS-01.pdf',
  'assets/TS-02.pdf',
  'assets/TS-03.pdf',
  'assets/TS-04.pdf',
  'assets/TS-05.pdf',
  'data/sites.json',
  'js/config.js',
  'js/cloud.js',
  'js/sync.js',
  'js/firebase-config.js',
  'js/hub-core.js',
  'js/committee.js',
  'js/nav.js',
  'js/update.js',
  'js/viewas.js',
  'js/picker.js',
  'js/sitedetail.js',
  'js/pack-core.js',
  'js/workday.js',
  'lib/leaflet/leaflet.js',
  'lib/leaflet/leaflet.css',
  'lib/qrcode.js',
  'lib/pdf-lib.min.js',
  'lib/jszip.min.js',
  'lib/xlsx.bundle.js',
  'lib/firebase/firebase-app.js',
  'lib/firebase/firebase-auth.js',
  'lib/firebase/firebase-firestore.js',
  'lib/leaflet/images/layers.png',
  'lib/leaflet/images/layers-2x.png',
  'lib/leaflet/images/marker-icon-2x.png',
  'lib/leaflet/images/marker-shadow.png',
  'lib/leaflet/images/marker-icon.png'
];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => null)))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url); if (url.origin !== location.origin) return;
  // pages: the newest copy when online, the saved copy when not
  if (req.mode === 'navigate' || /\.html$|\/$/.test(url.pathname)) {
    // ask the server every time (the web host's own cache can otherwise hand out a page up to 10 minutes old)
    e.respondWith(fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' })).then(r => { if (r.ok) { const cp = r.clone(); caches.open(VERSION).then(c => c.put(req, cp)); return r; } return caches.match(req, { ignoreSearch: true }).then(c => c || r); })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
    return;
  }
  // everything else: the saved copy first, refreshed in the background
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(n => { if (n.ok) { const cp = n.clone(); caches.open(VERSION).then(c => c.put(req, cp)); } return n; }).catch(() => hit);
    return hit || net;
  }));
});
