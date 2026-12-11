// WxTable's service worker (68.5): it keeps nothing. Chrome's one-tap install asks for a service worker that handles
// page loads, so page loads pass through it to the network; with no network, a one-line message instead of the browser's.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  if (e.request.mode !== 'navigate') return;   // scripts, data and pictures go straight to the network, as without it
  e.respondWith(fetch(e.request).catch(function () {
    return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>WxTable</title><body style="background:#000;color:#fff;font:16px sans-serif;padding:16px">' +
      'WxTable needs the internet for the forecast. Connect, then open it again.</body>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }));
});
