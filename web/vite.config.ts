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

/**
 * Find the index of the closing `}` matching the `{` at `openBraceIdx`,
 * skipping CSS string literals and block comments.
 */
function findMatchingBrace(css: string, openBraceIdx: number): number {
  let depth = 0;
  let inString: string | null = null;
  for (let i = openBraceIdx; i < css.length; i++) {
    const ch = css[i];
    if (inString) {
      if (ch === "\\" && i + 1 < css.length) {
        i++;
        continue;
      }
      if (ch === inString) inString = null;
      continue;
    }
    if (ch === "/" && css[i + 1] === "*") {
      const endComment = css.indexOf("*/", i + 2);
      if (endComment === -1) return -1;
      i = endComment + 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = ch;
      continue;
    }
    if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Unwrap CSS `@layer` blocks while preserving exact source order, and remove
 * statement-only `@layer a, b;` declarations so WebViews older than Chrome 99
 * / Safari 15.4 do not drop the entire Tailwind v4 stylesheet.
 */
function unwrapAtLayers(css: string): string {
  let out = "";
  let i = 0;
  let inString: string | null = null;

  while (i < css.length) {
    const ch = css[i];
    if (inString) {
      out += ch;
      if (ch === "\\" && i + 1 < css.length) {
        out += css[i + 1];
        i += 2;
        continue;
      }
      if (ch === inString) inString = null;
      i++;
      continue;
    }
    if (ch === "/" && css[i + 1] === "*") {
      const endComment = css.indexOf("*/", i + 2);
      if (endComment === -1) {
        out += css.slice(i);
        break;
      }
      out += css.slice(i, endComment + 2);
      i = endComment + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = ch;
      out += ch;
      i++;
      continue;
    }

    if (
      ch === "@" &&
      css.startsWith("@layer", i) &&
      (i === 0 || !/[A-Za-z0-9_-]/.test(css[i - 1])) &&
      /[\s{;]/.test(css[i + 6] || "")
    ) {
      let j = i + 6;
      let headerStr: string | null = null;
      while (j < css.length) {
        const c = css[j];
        if (headerStr) {
          if (c === "\\" && j + 1 < css.length) {
            j += 2;
            continue;
          }
          if (c === headerStr) headerStr = null;
          j++;
          continue;
        }
        if (c === "/" && css[j + 1] === "*") {
          const endComment = css.indexOf("*/", j + 2);
          if (endComment === -1) {
            j = css.length;
            break;
          }
          j = endComment + 2;
          continue;
        }
        if (c === '"' || c === "'") {
          headerStr = c;
          j++;
          continue;
        }
        if (c === ";" || c === "{") break;
        j++;
      }

      if (css[j] === ";") {
        i = j + 1;
        continue;
      }
      if (css[j] === "{") {
        const closeIdx = findMatchingBrace(css, j);
        if (closeIdx !== -1) {
          out += unwrapAtLayers(css.slice(j + 1, closeIdx));
          i = closeIdx + 1;
          continue;
        }
      }
    }

    out += ch;
    i++;
  }

  return out;
}

/**
 * Unwrap Tailwind v4's Safari/Firefox-only `@supports` wrapper around the
 * `--tw-*` fallback property initializer so older Chromium WebViews (< 85)
 * that lack `@property` also initialize `--tw-border-style`, `--tw-shadow`, etc.
 */
function unwrapTwPropertiesFallback(css: string): string {
  const marker = "@supports (((-webkit-hyphens:none))";
  let idx = css.indexOf(marker);
  while (idx !== -1) {
    const openIdx = css.indexOf("{", idx);
    if (openIdx === -1) break;
    const closeIdx = findMatchingBrace(css, openIdx);
    if (closeIdx === -1) break;
    const inner = css.slice(openIdx + 1, closeIdx);
    css = css.slice(0, idx) + inner + css.slice(closeIdx + 1);
    idx = css.indexOf(marker, idx + inner.length);
  }
  return css;
}

/**
 * Returns true if `value` contains whitespace outside parentheses (i.e. a
 * multi-value shorthand that should not be naively duplicated).
 */
function hasTopLevelWhitespace(value: string): boolean {
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === "(") depth++;
    else if (ch === ")" && depth > 0) depth--;
    else if (depth === 0 && /\s/.test(ch)) return true;
  }
  return false;
}

/**
 * Lower single-value LTR logical spacing declarations (`padding-inline`,
 * `padding-block`, `margin-inline`, `margin-block`, `margin-block-start`,
 * `margin-block-end`) to physical properties for Chrome 80-86 / Safari 14.0.
 */
function lowerLogicalSpacing(css: string): string {
  const pairMap: Record<string, [string, string]> = {
    "padding-inline": ["padding-left", "padding-right"],
    "padding-block": ["padding-top", "padding-bottom"],
    "margin-inline": ["margin-left", "margin-right"],
    "margin-block": ["margin-top", "margin-bottom"],
  };
  const singleMap: Record<string, string> = {
    "margin-block-start": "margin-top",
    "margin-block-end": "margin-bottom",
  };

  return css.replace(
    /([{;])((?:padding|margin)-(?:inline|block)(?:-(?:start|end))?):([^;{}]+)(?=[;}])/g,
    (full, prefix: string, prop: string, rawVal: string) => {
      const val = rawVal.trim();
      if (!val) return full;
      if (singleMap[prop]) {
        return `${prefix}${singleMap[prop]}:${val}`;
      }
      if (pairMap[prop] && !hasTopLevelWhitespace(val)) {
        const [a, b] = pairMap[prop];
        return `${prefix}${a}:${val};${b}:${val}`;
      }
      return full;
    }
  );
}

/**
 * Post-process emitted CSS bundles for broad messaging-app WebView compatibility
 * (DingTalk/HiWork UWS Chrome 100, older WeChat X5/Android WebView, iOS 14-16 Safari).
 */
function legacyWebViewCssCompat(): Plugin {
  return {
    name: "legacy-webview-css-compat",
    enforce: "post",
    generateBundle(_options, bundle) {
      for (const asset of Object.values(bundle)) {
        if (asset.type !== "asset" || !asset.fileName.endsWith(".css")) continue;
        const raw =
          typeof asset.source === "string"
            ? asset.source
            : Buffer.from(asset.source).toString("utf8");

        let css = unwrapAtLayers(raw);
        css = unwrapTwPropertiesFallback(css);
        // Safari < 15.4 drops an entire selector list when `::backdrop` is present.
        css = css.replace(/,\s*::backdrop(?=\s*\{)/g, "");
        // Lower logical `inset:0` and `inset-inline:0` for Chrome 80-86 / Safari 14.0.
        css = css.replace(/([{;])inset:0([;}])/g, "$1top:0;right:0;bottom:0;left:0$2");
        css = css.replace(/([{;])inset-inline:0([;}])/g, "$1left:0;right:0$2");
        // Lower LTR logical spacing properties for Chrome 80-86 / Safari 14.0.
        css = lowerLogicalSpacing(css);

        asset.source = css;
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), legacyWebViewCssCompat(), serveContentWithRange()],
  build: {
    target: ["chrome87", "safari14", "edge88", "firefox78"],
    cssTarget: ["chrome80", "safari14"],
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
  },
});
