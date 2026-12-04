const CACHE = "vinxa-v1";
const ASSETS = "/assets/v1/";
const SHELL = [
  "/", "/view",
  ...["styles.css", "icons.svg", "recorder.js", "viewer.js", "microphone.js", "pcm-worker.js", "pcm-worklet.js",
    "live-worker.js", "recognizers.js", "speaker-worker.js", "speakers.js", "notes.js", "share.js"]
    .map((file) => ASSETS + file),
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("vinxa-") && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const model = /^\/assets\/v1\/models\/(?:shruti|zipformer|diarization)\//u.test(url.pathname);
  if (!model && !SHELL.includes(url.pathname)) return;

  let writeBack;
  const serve = (async () => {
    const cache = await caches.open(CACHE);
    if (model) {
      const cached = await cache.match(request);
      if (cached) return cached;
    }
    try {
      const response = await fetch(request);
      if (response.ok && response.status !== 206) writeBack = cache.put(request, response.clone());
      return response;
    } catch (error) {
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      throw error;
    }
  })();
  event.respondWith(serve);
  event.waitUntil(serve.then(() => writeBack).catch(() => {}));
});
