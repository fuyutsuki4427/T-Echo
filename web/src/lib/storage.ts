import type {
  BilingualLayout,
  ChapterData,
  ChapterManifestEntry,
  ReadingMode,
  ThemeMode,
} from "../types";
import { clampPlaybackRate, DEFAULT_PLAYBACK_RATE } from "./playbackRate";

const CONTENT_CACHE_NAME = "t-echo-content-v1";
const PREFS_KEY = "t_echo_prefs_v1";
const PROGRESS_KEY = "t_echo_progress_v1";
const STARRED_TERMS_KEY = "t_echo_starred_terms_v1";

export interface ReaderPrefs {
  readingMode: ReadingMode;
  bilingualLayout: BilingualLayout;
  playbackRate: number;
  theme: ThemeMode;
  autoFollow: boolean;
  fontSize: "sm" | "md" | "lg";
}

export interface ChapterProgress {
  chapterId: string;
  sectionId: string;
  blockId: string;
  timeMs: number;
  updatedAt: number;
}

const DEFAULT_PREFS: ReaderPrefs = {
  readingMode: "bilingual",
  bilingualLayout: "paragraph",
  playbackRate: DEFAULT_PLAYBACK_RATE,
  theme: "light",
  autoFollow: true,
  fontSize: "md",
};

export function loadPrefs(): ReaderPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const merged = { ...DEFAULT_PREFS, ...JSON.parse(raw) } as ReaderPrefs;
    return {
      ...merged,
      bilingualLayout: merged.bilingualLayout === "sentence" ? "sentence" : "paragraph",
      playbackRate: clampPlaybackRate(merged.playbackRate),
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

export function loadProgress(chapterId: string): ChapterProgress | null {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, ChapterProgress>;
    return map[chapterId] || null;
  } catch {
    return null;
  }
}

export function saveProgress(progress: ChapterProgress): void {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    const map: Record<string, ChapterProgress> = raw ? JSON.parse(raw) : {};
    map[progress.chapterId] = progress;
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
}

function collectChapterAssets(
  entry: ChapterManifestEntry,
  chapter: ChapterData,
  termsUrl: string,
  termsAudioUrl?: string
): string[] {
  const urls = new Set<string>();
  urls.add("/content/manifest.json");
  urls.add(contentUrl(termsUrl));
  if (termsAudioUrl) urls.add(contentUrl(termsAudioUrl));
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
  entry: ChapterManifestEntry,
  chapter: ChapterData,
  termsUrl: string,
  termsAudioUrl?: string
): Promise<OfflineStatus> {
  if (typeof caches === "undefined") {
    return { supported: false, cachedCount: 0, totalCount: 0, isComplete: false };
  }
  const assets = collectChapterAssets(entry, chapter, termsUrl, termsAudioUrl);
  const cache = await caches.open(CONTENT_CACHE_NAME);
  let cachedCount = 0;
  for (const u of assets) {
    const hit = await cache.match(u);
    if (hit) cachedCount += 1;
  }
  return {
    supported: true,
    cachedCount,
    totalCount: assets.length,
    isComplete: assets.length > 0 && cachedCount === assets.length,
  };
}

export async function downloadChapterOffline(
  entry: ChapterManifestEntry,
  chapter: ChapterData,
  termsUrl: string,
  onProgress?: (done: number, total: number) => void,
  termsAudioUrl?: string
): Promise<void> {
  if (typeof caches === "undefined") return;
  if (navigator.storage?.persist) {
    navigator.storage.persist().catch(() => {});
  }
  const assets = collectChapterAssets(entry, chapter, termsUrl, termsAudioUrl);
  const cache = await caches.open(CONTENT_CACHE_NAME);
  let done = 0;
  for (const u of assets) {
    const existing = await cache.match(u);
    if (!existing) {
      const resp = await fetch(u, { cache: "no-cache", credentials: "same-origin" });
      if (resp.ok) {
        await cache.put(u, resp.clone());
      }
    }
    done += 1;
    onProgress?.(done, assets.length);
  }
}

export async function clearChapterOffline(
  entry: ChapterManifestEntry,
  chapter: ChapterData,
  termsUrl: string,
  termsAudioUrl?: string
): Promise<void> {
  if (typeof caches === "undefined") return;
  const assets = collectChapterAssets(entry, chapter, termsUrl, termsAudioUrl);
  const cache = await caches.open(CONTENT_CACHE_NAME);
  for (const u of assets) {
    await cache.delete(u);
  }
}
