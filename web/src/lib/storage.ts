import type {
  BilingualLayout,
  BookManifestEntry,
  ChapterData,
  ChapterManifestEntry,
  LookupTriggerMode,
  Manifest,
  ReadingMode,
  ShadowPauseMode,
  ShadowRepeats,
  ThemeMode,
} from "../types";
import { clampPlaybackRate, DEFAULT_PLAYBACK_RATE } from "./playbackRate";
import { clampShadowPauseSec, DEFAULT_SHADOW_PAUSE_SEC } from "./shadowPause";

const CONTENT_CACHE_NAME = "t-echo-content-v1";
const PREFS_KEY = "t_echo_prefs_v1";
const PROGRESS_KEY = "t_echo_progress_v1";
const STARRED_TERMS_KEY = "t_echo_starred_terms_v1";
const SELECTION_KEY = "t_echo_selection_v1";
const OFFLINE_META_KEY = "t_echo_offline_meta_v1";

export interface ReaderPrefs {
  readingMode: ReadingMode;
  bilingualLayout: BilingualLayout;
  playbackRate: number;
  theme: ThemeMode;
  autoFollow: boolean;
  fontSize: "sm" | "md" | "lg";
  shadowPause: ShadowPauseMode;
  shadowPauseSec: number;
  shadowRepeats: ShadowRepeats;
  lookupTrigger: LookupTriggerMode;
  lookupAutoSpeak: boolean;
}

export interface ChapterProgress {
  chapterId: string;
  sectionId: string;
  blockId: string;
  timeMs: number;
  updatedAt: number;
}

export interface ChapterSelection {
  bookId: string;
  chapterId: string;
}

export interface OfflineChapterReceipt {
  bookId: string;
  chapterId: string;
  textHash: string;
  audioHashes: string[];
  termsAudioUrl?: string;
  vocabUrl?: string;
  vocabAudioUrl?: string;
  assetUrls: string[];
  downloadedAt: number;
}

const DEFAULT_PREFS: ReaderPrefs = {
  readingMode: "bilingual",
  bilingualLayout: "paragraph",
  playbackRate: DEFAULT_PLAYBACK_RATE,
  theme: "light",
  autoFollow: true,
  fontSize: "md",
  shadowPause: "match",
  shadowPauseSec: DEFAULT_SHADOW_PAUSE_SEC,
  shadowRepeats: 1,
  lookupTrigger: "dblclick",
  lookupAutoSpeak: true,
};

export function loadPrefs(): ReaderPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const merged = { ...DEFAULT_PREFS, ...JSON.parse(raw) } as ReaderPrefs;
    const shadowPause: ShadowPauseMode =
      merged.shadowPause === "short" ||
      merged.shadowPause === "long" ||
      merged.shadowPause === "custom"
        ? merged.shadowPause
        : "match";
    const shadowPauseSec = clampShadowPauseSec(merged.shadowPauseSec);
    const shadowRepeats: ShadowRepeats = merged.shadowRepeats === 2 ? 2 : 1;
    const lookupTrigger: LookupTriggerMode =
      merged.lookupTrigger === "longpress" ? "longpress" : "dblclick";
    const lookupAutoSpeak =
      typeof merged.lookupAutoSpeak === "boolean" ? merged.lookupAutoSpeak : true;
    return {
      ...merged,
      bilingualLayout: merged.bilingualLayout === "sentence" ? "sentence" : "paragraph",
      playbackRate: clampPlaybackRate(merged.playbackRate),
      shadowPause,
      shadowPauseSec,
      shadowRepeats,
      lookupTrigger,
      lookupAutoSpeak,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: ReaderPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore quota errors
  }
}

export function loadSelection(): ChapterSelection | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const qBook = params.get("book")?.trim();
    const qChapter = params.get("chapter")?.trim();
    if (qBook && qChapter) {
      return { bookId: qBook, chapterId: qChapter };
    }
    const raw = localStorage.getItem(SELECTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ChapterSelection>;
    if (typeof parsed.bookId === "string" && typeof parsed.chapterId === "string") {
      return { bookId: parsed.bookId, chapterId: parsed.chapterId };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSelection(selection: ChapterSelection): void {
  try {
    localStorage.setItem(SELECTION_KEY, JSON.stringify(selection));
  } catch {
    // ignore
  }
}

export function resolveChapterSelection(
  manifest: Manifest,
  preferred: ChapterSelection | null
): { book: BookManifestEntry; chapterEntry: ChapterManifestEntry } | null {
  if (!manifest.books || manifest.books.length === 0) return null;
  const book =
    (preferred && manifest.books.find((b) => b.book_id === preferred.bookId)) ||
    manifest.books[0];
  if (!book || !book.chapters || book.chapters.length === 0) return null;
  const chapterEntry =
    (preferred && book.chapters.find((c) => c.chapter_id === preferred.chapterId)) ||
    book.chapters[0];
  return { book, chapterEntry };
}

export function loadProgress(chapterId: string, bookId?: string): ChapterProgress | null {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, ChapterProgress>;
    if (bookId && map[`${bookId}:${chapterId}`]) {
      return map[`${bookId}:${chapterId}`];
    }
    return map[chapterId] || null;
  } catch {
    return null;
  }
}

export function saveProgress(progress: ChapterProgress, bookId?: string): void {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    const map: Record<string, ChapterProgress> = raw ? JSON.parse(raw) : {};
    const key = bookId ? `${bookId}:${progress.chapterId}` : progress.chapterId;
    map[key] = progress;
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function loadStarredTerms(): string[] {
  try {
    const raw = localStorage.getItem(STARRED_TERMS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveStarredTerms(ids: string[]): void {
  try {
    localStorage.setItem(STARRED_TERMS_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

export function contentUrl(relPath: string): string {
  const clean = relPath.replace(/^\/+/, "");
  return `/content/${clean}`;
}

export interface OfflineStatus {
  supported: boolean;
  cachedCount: number;
  totalCount: number;
  isComplete: boolean;
  hasUpdate: boolean;
  downloadedAt: number | null;
  staleAssetCount: number;
}

function receiptKey(bookId: string, chapterId: string): string {
  return `${bookId}:${chapterId}`;
}

function loadOfflineReceipts(): Record<string, OfflineChapterReceipt> {
  try {
    const raw = localStorage.getItem(OFFLINE_META_KEY);
    return raw ? (JSON.parse(raw) as Record<string, OfflineChapterReceipt>) : {};
  } catch {
    return {};
  }
}

function saveOfflineReceipts(receipts: Record<string, OfflineChapterReceipt>): void {
  try {
    localStorage.setItem(OFFLINE_META_KEY, JSON.stringify(receipts));
  } catch {
    // ignore
  }
}

function currentAudioHashes(entry: ChapterManifestEntry): string[] {
  return entry.audio_sections.map((s) => s.sha256 || s.audio_url);
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function collectChapterAssets(
  entry: ChapterManifestEntry,
  chapter: ChapterData,
  termsUrl: string,
  termsAudioUrl?: string,
  vocabUrl?: string,
  vocabAudioUrl?: string
): string[] {
  const urls = new Set<string>();
  urls.add("/content/manifest.json");
  urls.add(contentUrl(termsUrl));
  if (termsAudioUrl) urls.add(contentUrl(termsAudioUrl));
  if (vocabUrl) urls.add(contentUrl(vocabUrl));
  if (vocabAudioUrl) urls.add(contentUrl(vocabAudioUrl));
  urls.add(contentUrl(entry.chapter_url));
  if (entry.cover_image) urls.add(contentUrl(entry.cover_image));
  for (const sec of entry.audio_sections) {
    urls.add(contentUrl(sec.audio_url));
  }
  for (const b of chapter.blocks) {
    if (b.image_path) urls.add(contentUrl(b.image_path));
  }
  return Array.from(urls);
}

export async function getChapterOfflineStatus(
  bookId: string,
  entry: ChapterManifestEntry,
  chapter: ChapterData,
  termsUrl: string,
  termsAudioUrl?: string,
  vocabUrl?: string,
  vocabAudioUrl?: string
): Promise<OfflineStatus> {
  if (typeof caches === "undefined") {
    return {
      supported: false,
      cachedCount: 0,
      totalCount: 0,
      isComplete: false,
      hasUpdate: false,
      downloadedAt: null,
      staleAssetCount: 0,
    };
  }
  const cache = await caches.open(CONTENT_CACHE_NAME);
  let resolvedVocabAudioUrl = vocabAudioUrl;
  if (!resolvedVocabAudioUrl && vocabUrl) {
    const cachedVocab = await cache.match(contentUrl(vocabUrl));
    if (cachedVocab) {
      try {
        const parsed = (await cachedVocab.clone().json()) as { vocab_audio_url?: string };
        if (parsed.vocab_audio_url) resolvedVocabAudioUrl = parsed.vocab_audio_url;
      } catch {
        // ignore malformed cached JSON
      }
    }
  }
  const assets = collectChapterAssets(
    entry,
    chapter,
    termsUrl,
    termsAudioUrl,
    vocabUrl,
    resolvedVocabAudioUrl
  );
  const assetSet = new Set(assets);
  let cachedCount = 0;
  for (const u of assets) {
    const hit = await cache.match(u);
    if (hit) cachedCount += 1;
  }

  const isComplete = assets.length > 0 && cachedCount === assets.length;
  const receipts = loadOfflineReceipts();
  const receipt = receipts[receiptKey(bookId, entry.chapter_id)] || null;
  const expectedHashes = currentAudioHashes(entry);

  let hasUpdate = false;
  let staleAssetCount = 0;

  if (receipt) {
    const hashChanged =
      receipt.textHash !== entry.text_hash ||
      !arraysEqual(receipt.audioHashes || [], expectedHashes) ||
      (receipt.termsAudioUrl || "") !== (termsAudioUrl || "") ||
      (receipt.vocabUrl || "") !== (vocabUrl || "") ||
      (receipt.vocabAudioUrl || "") !== (resolvedVocabAudioUrl || "");
    const staleUrls = (receipt.assetUrls || []).filter((u) => !assetSet.has(u));
    staleAssetCount = staleUrls.length;
    hasUpdate = hashChanged || !isComplete || staleAssetCount > 0;
  } else if (cachedCount > 0 && !isComplete) {
    // Legacy download before receipts existed, and some newly hashed assets are missing
    hasUpdate = true;
  }

  return {
    supported: true,
    cachedCount,
    totalCount: assets.length,
    isComplete,
    hasUpdate,
    downloadedAt: receipt?.downloadedAt ?? null,
    staleAssetCount,
  };
}

export async function downloadChapterOffline(
  bookId: string,
  entry: ChapterManifestEntry,
  chapter: ChapterData,
  termsUrl: string,
  onProgress?: (done: number, total: number) => void,
  termsAudioUrl?: string,
  forceRefresh = false,
  vocabUrl?: string,
  vocabAudioUrl?: string
): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  if (navigator.storage?.persist) {
    navigator.storage.persist().catch(() => {});
  }
  let resolvedVocabAudioUrl = vocabAudioUrl;
  const allAssets = collectChapterAssets(
    entry,
    chapter,
    termsUrl,
    termsAudioUrl,
    vocabUrl,
    resolvedVocabAudioUrl
  );
  const nonManifestAssets = allAssets.filter((u) => u !== "/content/manifest.json");
  const cache = await caches.open(CONTENT_CACHE_NAME);

  let totalAssets = allAssets.length;
  let done = 0;
  let allOk = true;
  const vocabJsonUrl = vocabUrl ? contentUrl(vocabUrl) : null;
  for (let i = 0; i < nonManifestAssets.length; i++) {
    const u = nonManifestAssets[i];
    const isJson = u.endsWith(".json");
    const existing = await cache.match(u);
    let respForInspect: Response | undefined = existing;
    if (!existing || isJson || forceRefresh) {
      const resp = await fetch(u, { cache: "no-cache", credentials: "same-origin" });
      if (resp.ok) {
        await cache.put(u, resp.clone());
        respForInspect = resp;
      } else {
        allOk = false;
      }
    }
    // If vocab.json was unavailable on initial load or updated to a newer hashed sprite on server,
    // replace any stale vocab sprite URL in the download queue so receipts stay exact and clean.
    if (vocabJsonUrl && u === vocabJsonUrl && respForInspect) {
      try {
        const parsed = (await respForInspect.clone().json()) as { vocab_audio_url?: string };
        const freshSprite = parsed.vocab_audio_url;
        if (freshSprite && freshSprite !== resolvedVocabAudioUrl) {
          if (resolvedVocabAudioUrl) {
            const staleUrl = contentUrl(resolvedVocabAudioUrl);
            const staleIdx = nonManifestAssets.indexOf(staleUrl);
            if (staleIdx > i) {
              nonManifestAssets.splice(staleIdx, 1);
              totalAssets -= 1;
            }
            const staleAllIdx = allAssets.indexOf(staleUrl);
            if (staleAllIdx >= 0) {
              allAssets.splice(staleAllIdx, 1);
            }
          }
          resolvedVocabAudioUrl = freshSprite;
          const spriteUrl = contentUrl(freshSprite);
          if (!nonManifestAssets.includes(spriteUrl)) {
            nonManifestAssets.push(spriteUrl);
            allAssets.push(spriteUrl);
            totalAssets += 1;
          }
        }
      } catch {
        // ignore malformed JSON
      }
    }
    done += 1;
    onProgress?.(done, totalAssets);
  }
  const assetSet = new Set(allAssets);

  // Only update cached /content/manifest.json after all chapter assets succeeded,
  // and preserve other already-cached chapters' previous entries so updating chapter A
  // never invalidates chapter B's offline audio hashes.
  const key = receiptKey(bookId, entry.chapter_id);
  const receipts = loadOfflineReceipts();
  const prevReceipt = receipts[key];

  if (allOk) {
    const mResp = await fetch("/content/manifest.json", {
      cache: "no-cache",
      credentials: "same-origin",
    });
    if (mResp.ok) {
      const freshManifest = (await mResp.json()) as Manifest;
      const existingManifestResp = await cache.match("/content/manifest.json");
      let mergedManifest: Manifest = freshManifest;

      if (existingManifestResp) {
        try {
          const prevManifest = (await existingManifestResp.json()) as Manifest;
          const prevChapterMap = new Map<string, ChapterManifestEntry>();
          for (const b of prevManifest.books || []) {
            for (const c of b.chapters || []) {
              prevChapterMap.set(receiptKey(b.book_id, c.chapter_id), c);
            }
          }
          mergedManifest = {
            ...freshManifest,
            books: freshManifest.books.map((b) => ({
              ...b,
              chapters: b.chapters.map((c) => {
                const ck = receiptKey(b.book_id, c.chapter_id);
                if (ck === key) return c;
                // Keep previously cached manifest entry for OTHER chapters that already have an offline receipt
                if (receipts[ck] && prevChapterMap.has(ck)) {
                  return prevChapterMap.get(ck)!;
                }
                return c;
              }),
            })),
          };
        } catch {
          mergedManifest = freshManifest;
        }
      }

      await cache.put(
        "/content/manifest.json",
        new Response(JSON.stringify(mergedManifest, null, 2), {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        })
      );
    } else {
      allOk = false;
    }
  }
  done += 1;
  onProgress?.(done, totalAssets);

  if (allOk) {
    receipts[key] = {
      bookId,
      chapterId: entry.chapter_id,
      textHash: entry.text_hash,
      audioHashes: currentAudioHashes(entry),
      termsAudioUrl,
      vocabUrl,
      vocabAudioUrl: resolvedVocabAudioUrl,
      assetUrls: allAssets,
      downloadedAt: Date.now(),
    };
    saveOfflineReceipts(receipts);

    // Prune stale hashed audio/image URLs from the previous receipt if no other cached chapter references them
    if (prevReceipt?.assetUrls?.length) {
      const otherReferenced = new Set<string>();
      for (const [k, r] of Object.entries(receipts)) {
        if (k === key) continue;
        for (const u of r.assetUrls || []) otherReferenced.add(u);
      }
      for (const oldUrl of prevReceipt.assetUrls) {
        if (!assetSet.has(oldUrl) && !otherReferenced.has(oldUrl)) {
          await cache.delete(oldUrl);
        }
      }
    }
  }
  return allOk;
}

export async function clearChapterOffline(
  bookId: string,
  entry: ChapterManifestEntry,
  chapter: ChapterData,
  termsUrl: string,
  termsAudioUrl?: string,
  vocabUrl?: string,
  vocabAudioUrl?: string
): Promise<void> {
  if (typeof caches === "undefined") return;
  const key = receiptKey(bookId, entry.chapter_id);
  const receipts = loadOfflineReceipts();
  const prevReceipt = receipts[key];
  delete receipts[key];
  saveOfflineReceipts(receipts);

  const otherReferenced = new Set<string>();
  for (const r of Object.values(receipts)) {
    for (const u of r.assetUrls || []) otherReferenced.add(u);
  }

  const assets = new Set(
    collectChapterAssets(
      entry,
      chapter,
      termsUrl,
      termsAudioUrl,
      vocabUrl,
      vocabAudioUrl
    )
  );
  for (const u of prevReceipt?.assetUrls || []) assets.add(u);

  const cache = await caches.open(CONTENT_CACHE_NAME);
  for (const u of assets) {
    if (!otherReferenced.has(u)) {
      await cache.delete(u);
    }
  }
}
