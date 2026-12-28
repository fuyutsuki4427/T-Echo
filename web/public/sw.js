const CACHE_APP = "t-echo-app-v5";
const CACHE_CONTENT = "t-echo-content-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_APP)
      .then((cache) =>
        cache.addAll(["/", "/index.html", "/manifest.webmanifest", "/icon.svg"]).catch(() => {})
      )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("t-echo-app-") && k !== CACHE_APP)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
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

  // Never intercept or cache authentication/API endpoints
  if (url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/content/")) {
    // JSON content: network-first online so sentence alignments stay fresh, falling back to
    // cache on network errors or 5xx (never swallowing 401/403 auth responses).
    // Only refresh cached text JSONs (not manifest.json) so downloaded audio hashes stay consistent.
    if (url.pathname.endsWith(".json")) {
      const isManifest = url.pathname === "/content/manifest.json";
      event.respondWith(
        (async () => {
          const cache = await caches.open(CACHE_CONTENT);
          const cached = await cache.match(url.pathname);
          try {
            const resp = await fetch(event.request);
            if (resp.ok) {
              if (cached && !isManifest) {
                cache.put(url.pathname, resp.clone()).catch(() => {});
              }
              return resp;
            }
            if (resp.status >= 500 && cached) {
              return cached;
            }
            return resp;
          } catch {
            if (cached) return cached;
            throw new Error("Offline and JSON not cached");
          }
        })()
      );
      return;
    }

    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_CONTENT);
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
