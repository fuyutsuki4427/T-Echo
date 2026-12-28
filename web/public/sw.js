const CACHE_APP = "t-echo-app-v1";
const CACHE_CONTENT = "t-echo-content-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_APP).then((cache) => cache.addAll(["/", "/index.html", "/manifest.webmanifest", "/icon.svg"]).catch(() => {}))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

/**
 * Serve cached audio files with proper 206 Partial Content Range slicing
 * so offline cached .m4a files STILL seek cleanly on iOS Safari!
 */
async function respondWithRangeSupport(request, cachedResponse) {
  const rangeHeader = request.headers.get("range");
  if (!rangeHeader) return cachedResponse;

  const buf = await cachedResponse.arrayBuffer();
  const total = buf.byteLength;
  const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
  if (!match) return cachedResponse;

  const start = match[1] ? parseInt(match[1], 10) : 0;
  const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
  if (start >= total || start > end) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${total}` },
    });
  }

  const sliced = buf.slice(start, end + 1);
  return new Response(sliced, {
    status: 206,
    statusText: "Partial Content",
    headers: {
      "Content-Type": cachedResponse.headers.get("Content-Type") || "audio/mp4",
      "Content-Range": `bytes ${start}-${end}/${total}`,
      "Content-Length": String(sliced.byteLength),
      "Accept-Ranges": "bytes",
    },
  });
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/content/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_CONTENT);
        // Match ignoring Range header so full cached audio serves any Range request
        const cached = await cache.match(url.pathname);
        if (cached) {
          return respondWithRangeSupport(event.request, cached);
        }
        return fetch(event.request);
      })()
    );
    return;
  }

  // Network-first for app shell so dev/updates stay fresh, fallback to cache offline
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() => caches.match("/index.html"))
    );
  }
});
