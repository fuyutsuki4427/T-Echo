import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const CONTENT_ROOT = path.resolve(__dirname, "../content");

const MIME_MAP: Record<string, string> = {
  ".json": "application/json; charset=utf-8",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

/**
 * Serve ../content at /content with full HTTP Range (206 Partial Content) support.
 * HTTP Range is REQUIRED by iOS Safari for <audio> seeking and duration discovery.
 */
function serveContentWithRange(): Plugin {
  const middleware = (req: any, res: any, next: any) => {
    const rawUrl = (req.url || "").split("?")[0];
    if (!rawUrl.startsWith("/content/")) return next();

    const rel = decodeURIComponent(rawUrl.slice("/content/".length));
    const fullPath = path.resolve(CONTENT_ROOT, rel);
    if (!fullPath.startsWith(CONTENT_ROOT) || !fs.existsSync(fullPath)) {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }

    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) return next();

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_MAP[ext] || "application/octet-stream";
    const total = stat.size;
    const rangeHeader = req.headers.range;

    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Type", contentType);
    // Immutable cache for hashed audio files, short cache for manifests
    if (ext === ".m4a" || ext === ".webp") {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } else {
      res.setHeader("Cache-Control", "no-cache");
    }

    if (rangeHeader) {
      const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
      if (!match) {
        res.statusCode = 416;
        res.setHeader("Content-Range", `bytes */${total}`);
        res.end();
        return;
      }
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
      if (start >= total || start > end) {
        res.statusCode = 416;
        res.setHeader("Content-Range", `bytes */${total}`);
        res.end();
        return;
      }
      res.statusCode = 206;
      res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
      res.setHeader("Content-Length", String(end - start + 1));
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      fs.createReadStream(fullPath, { start, end }).pipe(res);
      return;
    }

    res.statusCode = 200;
    res.setHeader("Content-Length", String(total));
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(fullPath).pipe(res);
  };

  return {
    name: "serve-content-with-range",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serveContentWithRange()],
  server: {
    host: "0.0.0.0",
    port: 5173,
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
  },
});
