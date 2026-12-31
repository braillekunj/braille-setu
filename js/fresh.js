/* The hosted site has no service worker any more, so every visit fetches the live build.
   A browser that still has the old worker is cleaned here, on the first visit: the worker is
   unregistered and its caches are deleted, so it cannot answer with a build from last week.
   The offline route is the separate single-file page, which needs none of this. */
(function () {
  if (!('serviceWorker' in navigator)) return;
  try {
    navigator.serviceWorker.getRegistrations().then(function (list) {
      for (var i = 0; i < list.length; i++) list[i].unregister();
    })['catch'](function () {});
  } catch (e) {}
  try {
    if (window.caches && caches.keys) {
      caches.keys().then(function (keys) {
        for (var i = 0; i < keys.length; i++) caches.delete(keys[i]);
      })['catch'](function () {});
    }
  } catch (e) {}
})();
