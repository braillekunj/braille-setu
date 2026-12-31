/* Braille Setu service worker: the whole app in one cache, so the page runs with no network.

   The cache name carries the version. Bump VERSION on every deploy that changes any file
   below: the browser re-installs this worker when this file's bytes change, the new cache
   fills with the new files, and the old cache is thrown away in one go in activate. Nothing
   is served half old and half new.

   Everything the page needs is listed, the Grade 2 engine included: its glue, its wasm and
   every table it includes. That is the heavy part, and it is exactly the part that must not
   need the network. */

var VERSION = 'v2-2027-01-01a';
var CACHE = 'braille-setu-' + VERSION;

var ASSETS = [
  './',
  './style.css',
  './about.html',
  './privacy.html',
  './terms.html',
  './manifest.webmanifest',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './js/config.js',
  './js/site.js',
  './js/strings.js',
  './js/hindi.js',
  './js/english.js',
  './js/english2.js',
  './js/mixed.js',
  './js/brf.js',
  './js/docx.js',
  './js/zip.js',
  './js/epub.js',
  './js/docxout.js',
  './js/brfread.js',
  './js/app.js',
  './js/liblouis/liblouis.js',
  './js/liblouis/liblouis-3.40.wasm',
  './js/liblouis/tables/braille-patterns.cti',
  './js/liblouis/tables/en-ueb-chardefs.uti',
  './js/liblouis/tables/en-ueb-g1.ctb',
  './js/liblouis/tables/en-ueb-g2.ctb',
  './js/liblouis/tables/en-ueb-math.ctb',
  './js/liblouis/tables/en-us-brf.dis',
  './js/liblouis/tables/latinLetterDef6Dots.uti',
  './js/liblouis/tables/latinUppercaseComp6.uti',
  './js/liblouis/tables/spaces.uti',
  './js/liblouis/tables/text_nabcc.dis',
  './js/liblouis/tables/unicode.dis'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* cache: 'reload' asks the network, not the browser's HTTP cache: a deploy that lands
         file by file can otherwise fill this new cache with one old file, and every reader
         would keep it until the next version */
      return cache.addAll(ASSETS.map(function (url) {
        return new Request(url, { cache: 'reload' });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        if (name !== CACHE && name.indexOf('braille-setu-') === 0) return caches.delete(name);
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  /* only this app's own files: the embosser tool on 127.0.0.1 and anything else stays out */
  if (url.origin !== self.location.origin) return;

  /* The page and its own files are asked for from the network first, every time there is a
     network: a new deploy is picked up on the next ordinary reload, never on the one after it.
     With no network the cached copy answers, which is the whole point. The big things that
     never change between deploys (the engine and its tables) stay cache-first below. */
  var own = /\.(?:html|js|css|webmanifest)$/i.test(url.pathname);
  if (request.mode === 'navigate' || own) {
    event.respondWith(
      /* cache: 'reload' asks the network, not the browser's HTTP cache: without it a file the
         browser cached ten minutes ago answers even here, which is the same stale build by
         another door */
      fetch(request, { cache: 'reload' }).then(function (response) {
        if (response && response.ok && response.type === 'basic') {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      }).catch(function () {
        return caches.match(request).then(function (hit) {
          if (hit) return hit;
          return caches.match('./');
        });
      })
    );
    return;
  }

  /* Everything else is versioned by the cache name, so the cached copy is the right copy. */
  event.respondWith(
    caches.match(request).then(function (hit) {
      if (hit) return hit;
      return fetch(request).then(function (response) {
        if (response && response.ok && response.type === 'basic') {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      });
    })
  );
});
