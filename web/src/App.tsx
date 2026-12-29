import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpenText, Headphones, SpeakerHigh } from "@phosphor-icons/react";
import type {
  ActiveHighlightTarget,
  BilingualLayout,
  BookManifestEntry,
  ChapterData,
  ChapterManifestEntry,
  ContentBlock,
  LookupTriggerMode,
  Manifest,
  PracticeMode,
  ReadingMode,
  ShadowPauseMode,
  ShadowRepeats,
  TermEntry,
  TermsData,
  ThemeMode,
  VocabData,
} from "./types";
import {
  clearChapterOffline,
  contentUrl,
  downloadChapterOffline,
  getChapterOfflineStatus,
  loadPrefs,
  loadSelection,
  loadStarredTerms,
  resolveChapterSelection,
  savePrefs,
  saveSelection,
  saveStarredTerms,
  type ChapterSelection,
  type OfflineStatus,
  type ReaderPrefs,
} from "./lib/storage";
import { compileTermMatcher } from "./lib/termMatcher";
import { buildVocabIndex, resolveLookupAtOffset } from "./lib/vocabLookup";
import { clampShadowPauseSec } from "./lib/shadowPause";
import { useAudioPlayer } from "./hooks/useAudioPlayer";
import { useTermPronouncer } from "./hooks/useTermPronouncer";
import { useWordLookupGesture, type LookupGestureHit } from "./hooks/useWordLookupGesture";
import { TopBar } from "./components/TopBar";
import { ContentBlockCard } from "./components/ContentBlockCard";
import { AudioDock } from "./components/AudioDock";
import { TocDrawer } from "./components/TocDrawer";
import { GlossaryDrawer } from "./components/GlossaryDrawer";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { FigureLightbox } from "./components/FigureLightbox";
import { TermPopover, type ActiveLookupAnchor } from "./components/TermPopover";
import { LoginGate } from "./components/LoginGate";

const EMPTY_OFFLINE_STATUS: OfflineStatus = {
  supported: false,
  cachedCount: 0,
  totalCount: 0,
  isComplete: false,
  hasUpdate: false,
  downloadedAt: null,
  staleAssetCount: 0,
};

export default function App() {
  const [prefs, setPrefs] = useState<ReaderPrefs>(loadPrefs);
  const [practiceMode, setPracticeMode] = useState<PracticeMode>("off");
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [selection, setSelection] = useState<ChapterSelection | null>(loadSelection);
  const [chapter, setChapter] = useState<ChapterData | null>(null);
  const [terms, setTerms] = useState<TermEntry[]>([]);
  const [termsAudioUrl, setTermsAudioUrl] = useState<string | undefined>(undefined);
  const [vocabData, setVocabData] = useState<VocabData | null>(null);
  const [starredTermIds, setStarredTermIds] = useState<string[]>(loadStarredTerms);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chapterSwitchError, setChapterSwitchError] = useState<string | null>(null);
  const [chapterLoading, setChapterLoading] = useState(false);

  const [authEnabled, setAuthEnabled] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [tocOpen, setTocOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [glossaryInitialQuery, setGlossaryInitialQuery] = useState("");
  const [activeLookupAnchor, setActiveLookupAnchor] = useState<ActiveLookupAnchor | null>(null);
  const [activeHighlight, setActiveHighlight] = useState<ActiveHighlightTarget | null>(null);
  const [lightboxFigure, setLightboxFigure] = useState<ContentBlock | null>(null);

  const [offlineStatus, setOfflineStatus] = useState<OfflineStatus>(EMPTY_OFFLINE_STATUS);
  const [downloadingState, setDownloadingState] = useState<{
    chapterKey: string;
    done: number;
    total: number;
  } | null>(null);

  const [showReturnToActive, setShowReturnToActive] = useState(false);
  const userScrolledRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);
  const lastPopoverCloseRef = useRef<number>(0);
  const dismissedByOutsidePointerRef = useRef<boolean>(false);
  const lastTermClickRef = useRef<{ id: string; time: number } | null>(null);
  const loadedChapterRef = useRef<ChapterData | null>(null);
  const activeChapterKeyRef = useRef<string>("");

  loadedChapterRef.current = chapter;

  // Sync theme and preferences to document root / localStorage
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    savePrefs(prefs);
  }, [prefs]);

  // Step 1: Check optional server auth gate, then load manifest.json
  useEffect(() => {
    let cancelled = false;
    async function initManifest() {
      setLoadError(null);
      try {
        try {
          const meResp = await fetch("/api/me", {
            cache: "no-store",
            credentials: "same-origin",
          });
          if (meResp.ok) {
            const me = (await meResp.json()) as {
              authEnabled?: boolean;
              authenticated?: boolean;
            };
            if (cancelled) return;
            if (me.authEnabled) {
              setAuthEnabled(true);
              if (!me.authenticated) {
                setAuthRequired(true);
                setAuthChecked(true);
                return;
              }
            }
          }
        } catch {
          // Local dev/preview without /api/me falls through cleanly
        }

        if (cancelled) return;
        setAuthRequired(false);
        setAuthChecked(true);

        const mResp = await fetch("/content/manifest.json", {
          cache: "no-cache",
          credentials: "same-origin",
        });
        if (mResp.status === 401) {
          if (!cancelled) {
            setAuthEnabled(true);
            setAuthRequired(true);
          }
          return;
        }
        if (!mResp.ok) throw new Error(`无法读取 manifest.json (${mResp.status})`);
        const mData: Manifest = await mResp.json();
        if (cancelled) return;

        const resolved = resolveChapterSelection(mData, selection);
        if (!resolved) throw new Error("manifest.json 中没有可用的书籍或章节");

        setManifest(mData);
        setSelection((prev) =>
          prev &&
          prev.bookId === resolved.book.book_id &&
          prev.chapterId === resolved.chapterEntry.chapter_id
            ? prev
            : {
                bookId: resolved.book.book_id,
                chapterId: resolved.chapterEntry.chapter_id,
              }
        );
      } catch (err) {
        if (!cancelled) {
          setAuthChecked(true);
          setLoadError(err instanceof Error ? err.message : "内容加载失败");
        }
      }
    }
    initManifest();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadNonce]);

  const resolvedTarget = useMemo(
    () => (manifest ? resolveChapterSelection(manifest, selection) : null),
    [manifest, selection]
  );
  const book: BookManifestEntry | null = resolvedTarget?.book ?? null;
  const manifestEntry: ChapterManifestEntry | null = resolvedTarget?.chapterEntry ?? null;
  const activeChapterKey =
    book && manifestEntry ? `${book.book_id}:${manifestEntry.chapter_id}` : "";
  activeChapterKeyRef.current = activeChapterKey;

  // Step 2: Load active chapter + book terms whenever (book, chapter) selection changes
  useEffect(() => {
    if (!book || !manifestEntry) return;
    let cancelled = false;
    const targetBook = book;
    const targetEntry = manifestEntry;

    async function loadSelectedChapter() {
      setChapterLoading(true);
      setChapterSwitchError(null);
      try {
        const [chResp, termsResp, vocabResp] = await Promise.all([
          fetch(contentUrl(targetEntry.chapter_url), {
            cache: "no-cache",
            credentials: "same-origin",
          }),
          fetch(contentUrl(targetBook.terms_url), {
            cache: "no-cache",
            credentials: "same-origin",
          }),
          targetBook.vocab_url
            ? fetch(contentUrl(targetBook.vocab_url), {
                cache: "no-cache",
                credentials: "same-origin",
              }).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (
          chResp.status === 401 ||
          termsResp.status === 401 ||
          vocabResp?.status === 401
        ) {
          if (!cancelled) {
            setAuthEnabled(true);
            setAuthRequired(true);
          }
          return;
        }
        if (!chResp.ok) throw new Error(`无法读取章节内容 (${chResp.status})`);
        const chData: ChapterData = await chResp.json();
        const termsData: TermsData = termsResp.ok
          ? await termsResp.json()
          : { book_id: targetBook.book_id, terms: [] };
        const nextVocabData: VocabData | null =
          vocabResp && vocabResp.ok ? ((await vocabResp.json()) as VocabData) : null;

        if (cancelled) return;
        // Persist selection only after the chapter actually loaded so offline failures never trap the user
        saveSelection({ bookId: targetBook.book_id, chapterId: targetEntry.chapter_id });
        setLoadError(null);
        setChapter(chData);
        setTerms(termsData.terms);
        setTermsAudioUrl(termsData.terms_audio_url);
        setVocabData(nextVocabData);

        const status = await getChapterOfflineStatus(
          targetBook.book_id,
          targetEntry,
          chData,
          targetBook.terms_url,
          termsData.terms_audio_url,
          targetBook.vocab_url,
          nextVocabData?.vocab_audio_url
        );
        if (!cancelled) setOfflineStatus(status);
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "章节加载失败";
          const currentLoaded = loadedChapterRef.current;
          if (currentLoaded) {
            // Non-fatal switch failure (e.g. selecting an uncached chapter while offline):
            // keep the loaded chapter intact and revert selection instead of stranding the user.
            setChapterSwitchError(`切换章节失败（可能处于离线状态且该章未缓存）：${msg}`);
            setSelection({
              bookId: currentLoaded.book_id,
              chapterId: currentLoaded.chapter_id,
            });
          } else {
            setLoadError(msg);
          }
        }
      } finally {
        if (!cancelled) setChapterLoading(false);
      }
    }

    loadSelectedChapter();
    return () => {
      cancelled = true;
    };
  }, [book, manifestEntry]);

  const termMap = useMemo(() => {
    const m = new Map<string, TermEntry>();
    for (const t of terms) m.set(t.id, t);
    return m;
  }, [terms]);

  const blockMap = useMemo(() => {
    const m = new Map<string, ContentBlock>();
    for (const b of chapter?.blocks || []) m.set(b.block_id, b);
    return m;
  }, [chapter]);

  const termMatcher = useMemo(
    () => compileTermMatcher(terms, chapter?.chapter_id ?? manifestEntry?.chapter_id ?? "ch06"),
    [terms, chapter?.chapter_id, manifestEntry?.chapter_id]
  );

  const vocabIndex = useMemo(() => buildVocabIndex(vocabData), [vocabData]);

  const handlePlaybackRateChange = useCallback((rate: number) => {
    setPrefs((p) => ({ ...p, playbackRate: rate }));
  }, []);

  const sentenceControlsActive =
    prefs.bilingualLayout === "sentence" ||
    practiceMode === "sentence_loop" ||
    practiceMode === "shadow";

  const player = useAudioPlayer({
    bookId: book?.book_id ?? "fmo_tractor",
    chapter,
    audioSections: manifestEntry?.audio_sections ?? [],
    playbackRate: prefs.playbackRate,
    practiceMode,
    shadowPause: prefs.shadowPause,
    shadowPauseSec: prefs.shadowPauseSec,
    shadowRepeats: prefs.shadowRepeats,
    sentenceStepDefault: sentenceControlsActive,
    onPlaybackRateChange: handlePlaybackRateChange,
  });

  const pauseMainAudio = useCallback(() => {
    player.cancelShadowTimer(true);
    const el = player.audioRef.current;
    if (el && !el.paused) {
      el.pause();
    }
  }, [player]);

  const termPronouncer = useTermPronouncer({
    termsAudioUrl,
    vocabAudioUrl: vocabData?.vocab_audio_url,
    onBeforeSpeak: pauseMainAudio,
  });

  // Resolve active DOM element (sentence row in sentence layout, or block card in paragraph layout)
  const getActiveTargetEl = useCallback(
    (blockId?: string | null, sentenceDomId?: string | null): HTMLElement | null => {
      if (prefs.bilingualLayout === "sentence" && sentenceDomId) {
        const sentEl = document.getElementById(sentenceDomId);
        if (sentEl) return sentEl;
      }
      if (blockId) {
        return document.getElementById(`block-${blockId}`);
      }
      return null;
    },
    [prefs.bilingualLayout]
  );

  // Track user manual scrolling so auto-scroll doesn't fight them
  useEffect(() => {
    const onScroll = () => {
      userScrolledRef.current = true;
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = window.setTimeout(() => {
        userScrolledRef.current = false;
      }, 4500);

      const el = getActiveTargetEl(player.activeBlock?.block_id, player.activeUnit?.domId);
      if (el) {
        const rect = el.getBoundingClientRect();
        const inView = rect.top >= 64 && rect.bottom <= window.innerHeight - 140;
        const activePlayback = player.isPlaying || player.shadowCountdownMs !== null;
        setShowReturnToActive(!inView && activePlayback);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [
    player.activeBlock,
    player.activeUnit,
    player.isPlaying,
    player.shadowCountdownMs,
    getActiveTargetEl,
  ]);

  // Smooth auto-scroll to active block or active sentence row while playing
  const scrollToActiveTarget = useCallback(
    (blockId: string, sentenceDomId?: string | null, force = false) => {
      if (!force && userScrolledRef.current) return;
      const el = getActiveTargetEl(blockId, sentenceDomId);
      if (!el) return;
      if (!force && prefs.bilingualLayout === "sentence") {
        const rect = el.getBoundingClientRect();
        // Avoid jittery micro-scrolls when the next sentence is already comfortably centered
        const comfortablyVisible =
          rect.top >= 88 && rect.bottom <= window.innerHeight - 175;
        if (comfortablyVisible) {
          setShowReturnToActive(false);
          return;
        }
      }
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setShowReturnToActive(false);
    },
    [getActiveTargetEl, prefs.bilingualLayout]
  );

  const prevActiveFollowKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const blockId = player.activeBlock?.block_id ?? null;
    const followKey =
      prefs.bilingualLayout === "sentence"
        ? player.activeUnit?.unitId ?? blockId
        : blockId;

    if (
      blockId &&
      followKey &&
      followKey !== prevActiveFollowKeyRef.current &&
      (player.isPlaying || player.shadowCountdownMs !== null) &&
      prefs.autoFollow
    ) {
      prevActiveFollowKeyRef.current = followKey;
      scrollToActiveTarget(blockId, player.activeUnit?.domId, false);
    }
  }, [
    player.activeBlock,
    player.activeUnit,
    player.isPlaying,
    player.shadowCountdownMs,
    prefs.autoFollow,
    prefs.bilingualLayout,
    scrollToActiveTarget,
  ]);

  const toggleStarTerm = useCallback((termId: string) => {
    setStarredTermIds((prev) => {
      const next = prev.includes(termId)
        ? prev.filter((x) => x !== termId)
        : [termId, ...prev];
      saveStarredTerms(next);
      return next;
    });
  }, []);

  const handlePlayBlockGuarded = useCallback(
    (block: ContentBlock, sentenceIdx?: number) => {
      // Avoid accidental chapter audio jump on the same tap that dismisses an open term popover
      if (Date.now() - lastPopoverCloseRef.current < 220) return;
      player.playBlock(block, sentenceIdx);
    },
    [player]
  );

  const handleClosePopover = useCallback(
    (reason?: "outside-pointerdown" | "explicit") => {
      lastPopoverCloseRef.current = Date.now();
      dismissedByOutsidePointerRef.current = reason === "outside-pointerdown";
      setActiveLookupAnchor(null);
      setActiveHighlight(null);
    },
    []
  );

  const handleLookupHit = useCallback(
    (hit: LookupGestureHit) => {
      const block = blockMap.get(hit.blockId);
      if (!block) return;
      let text = "";
      if (hit.fieldKey === "en") {
        text = block.en || "";
      } else if (hit.fieldKey.startsWith("item:")) {
        const idx = Number(hit.fieldKey.slice(5));
        text = block.items_en?.[idx] || "";
      }
      if (!text) return;

      const resolved = resolveLookupAtOffset({
        blockId: hit.blockId,
        fieldKey: hit.fieldKey,
        text,
        charOffset: hit.charOffset,
        vocabIndex,
        termMatcher,
      });
      if (!resolved) return;

      dismissedByOutsidePointerRef.current = false;
      pauseMainAudio();
      setActiveLookupAnchor({
        target: resolved.target,
        rect: {
          top: hit.rect.top,
          bottom: hit.rect.bottom,
          left: hit.rect.left,
          right: hit.rect.right,
          width: hit.rect.width,
          height: hit.rect.height,
        },
      });
      setActiveHighlight(
        resolved.target.kind === "vocab"
          ? {
              blockId: hit.blockId,
              fieldKey: hit.fieldKey,
              spans: resolved.highlightSpans,
            }
          : null
      );

      if (prefs.lookupAutoSpeak) {
        if (resolved.target.kind === "term") {
          termPronouncer.speakTerm(resolved.target.term);
        } else {
          termPronouncer.speakVocab(resolved.target.entry);
        }
      }
    },
    [
      blockMap,
      vocabIndex,
      termMatcher,
      pauseMainAudio,
      prefs.lookupAutoSpeak,
      termPronouncer,
    ]
  );

  const shouldSuppressSinglePlay = useCallback(() => {
    if (dismissedByOutsidePointerRef.current) {
      dismissedByOutsidePointerRef.current = false;
      return true;
    }
    return Date.now() - lastPopoverCloseRef.current < 220;
  }, []);

  const lookupGesture = useWordLookupGesture({
    triggerMode: prefs.lookupTrigger,
    onLookupHit: handleLookupHit,
    shouldSuppressSinglePlay,
  });

  const handleSelectTerm = useCallback(
    (term: TermEntry, rect: DOMRect) => {
      lookupGesture.cancelPendingPlay();
      dismissedByOutsidePointerRef.current = false;
      // Suppress synthetic click emitted on release of a long-pressed inline term (regardless of hold duration)
      if (lookupGesture.consumeLongPressSuppression()) {
        return;
      }

      const now = Date.now();
      const prevClick = lastTermClickRef.current;
      const isQuickDoubleTapSameTerm =
        prevClick !== null &&
        prevClick.id === term.id &&
        now - prevClick.time < 340;
      lastTermClickRef.current = { id: term.id, time: now };

      setActiveHighlight(null);

      if (isQuickDoubleTapSameTerm) {
        setActiveLookupAnchor({
          target: { kind: "term", term },
          rect: {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
            width: rect.width,
            height: rect.height,
          },
        });
        termPronouncer.speakTerm(term);
        return;
      }

      setActiveLookupAnchor((prev) => {
        if (
          prev &&
          prev.target.kind === "term" &&
          prev.target.term.id === term.id &&
          Math.abs(prev.rect.top - rect.top) < 4 &&
          Math.abs(prev.rect.left - rect.left) < 4
        ) {
          return null;
        }
        return {
          target: { kind: "term", term },
          rect: {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
            width: rect.width,
            height: rect.height,
          },
        };
      });
    },
    [lookupGesture, termPronouncer]
  );

  const handleOpenInGlossary = useCallback((queryText: string) => {
    setActiveLookupAnchor(null);
    setActiveHighlight(null);
    setGlossaryInitialQuery(queryText);
    setGlossaryOpen(true);
  }, []);

  const handleDownloadOffline = useCallback(
    async (forceRefresh = false) => {
      if (!manifestEntry || !chapter || !book) return;
      const startedKey = `${book.book_id}:${manifestEntry.chapter_id}`;
      const vocabAudioUrl = vocabData?.vocab_audio_url;
      setDownloadingState({ chapterKey: startedKey, done: 0, total: 1 });
      try {
        await downloadChapterOffline(
          book.book_id,
          manifestEntry,
          chapter,
          book.terms_url,
          (done, total) => {
            setDownloadingState((prev) =>
              prev && prev.chapterKey === startedKey
                ? { chapterKey: startedKey, done, total }
                : prev
            );
          },
          termsAudioUrl,
          forceRefresh,
          book.vocab_url,
          vocabAudioUrl
        );
          if (activeChapterKeyRef.current === startedKey) {
            // Re-sync cached vocabData if vocab.json was refreshed/recovered during offline download
            let nextVocabAudioUrl = vocabAudioUrl;
            if (book.vocab_url && typeof caches !== "undefined") {
              try {
                const cache = await caches.open("t-echo-content-v1");
                const cachedVocab = await cache.match(contentUrl(book.vocab_url));
                if (cachedVocab) {
                  const parsed = (await cachedVocab.json()) as VocabData;
                  setVocabData(parsed);
                  nextVocabAudioUrl = parsed.vocab_audio_url;
                }
              } catch {
                // ignore
              }
            }
            const status = await getChapterOfflineStatus(
              book.book_id,
              manifestEntry,
              chapter,
              book.terms_url,
              termsAudioUrl,
              book.vocab_url,
              nextVocabAudioUrl
            );
            if (activeChapterKeyRef.current === startedKey) {
              setOfflineStatus(status);
            }
          }
      } finally {
        setDownloadingState((prev) => (prev?.chapterKey === startedKey ? null : prev));
      }
    },
    [manifestEntry, chapter, book, termsAudioUrl, vocabData?.vocab_audio_url]
  );

  const handleClearOffline = useCallback(async () => {
    if (!manifestEntry || !chapter || !book) return;
    const startedKey = `${book.book_id}:${manifestEntry.chapter_id}`;
    const vocabAudioUrl = vocabData?.vocab_audio_url;
    await clearChapterOffline(
      book.book_id,
      manifestEntry,
      chapter,
      book.terms_url,
      termsAudioUrl,
      book.vocab_url,
      vocabAudioUrl
    );
    if (activeChapterKeyRef.current === startedKey) {
      const status = await getChapterOfflineStatus(
        book.book_id,
        manifestEntry,
        chapter,
        book.terms_url,
        termsAudioUrl,
        book.vocab_url,
        vocabAudioUrl
      );
      if (activeChapterKeyRef.current === startedKey) {
        setOfflineStatus(status);
      }
    }
  }, [manifestEntry, chapter, book, termsAudioUrl, vocabData?.vocab_audio_url]);

  const handleSelectChapter = useCallback(
    (chapterId: string) => {
      if (!book) return;
      pauseMainAudio();
      termPronouncer.stopSpeaking();
      setActiveLookupAnchor(null);
      setActiveHighlight(null);
      setPracticeMode("off");
      prevActiveFollowKeyRef.current = null;
      setSelection({ bookId: book.book_id, chapterId });
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [book, pauseMainAudio, termPronouncer]
  );

  const handleJumpToSection = useCallback(
    (sectionId: string, firstBlockId: string) => {
      player.selectSection(sectionId, true);
      window.setTimeout(() => scrollToActiveTarget(firstBlockId, null, true), 80);
    },
    [player, scrollToActiveTarget]
  );

  const cycleFontSize = useCallback(() => {
    setPrefs((p) => ({
      ...p,
      fontSize: p.fontSize === "sm" ? "md" : p.fontSize === "md" ? "lg" : "sm",
    }));
  }, []);

  const handleLogout = useCallback(async () => {
    pauseMainAudio();
    termPronouncer.stopSpeaking();
    setActiveLookupAnchor(null);
    setActiveHighlight(null);
    try {
      await fetch("/api/logout", { method: "POST", credentials: "same-origin" });
    } catch {
      // ignore network error on logout
    }
    setManifest(null);
    setChapter(null);
    setTerms([]);
    setVocabData(null);
    setAuthRequired(true);
  }, [pauseMainAudio, termPronouncer]);

  if (authRequired) {
    return (
      <LoginGate
        onSuccess={() => {
          setAuthRequired(false);
          setReloadNonce((n) => n + 1);
        }}
      />
    );
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen-safe flex-col items-center justify-center p-6 text-center">
        <div
          className="max-w-md rounded-2xl border p-6"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <h1 className="text-lg font-bold">内容尚未就绪</h1>
          <p className="mt-2 text-sm" style={{ color: "var(--ink-secondary)" }}>
            {loadError}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="h-10 cursor-pointer rounded-xl px-4 text-xs font-semibold text-white"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              重试加载
            </button>
            {manifest && manifest.books[0]?.chapters[0] && (
              <button
                type="button"
                onClick={() => {
                  const b = manifest.books[0];
                  const c = b.chapters[0];
                  setLoadError(null);
                  setSelection({ bookId: b.book_id, chapterId: c.chapter_id });
                }}
                className="h-10 cursor-pointer rounded-xl px-4 text-xs font-semibold"
                style={{ backgroundColor: "var(--bg-muted)", color: "var(--ink-primary)" }}
              >
                返回默认章节
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!authChecked || !chapter || !manifestEntry || !book) {
    return (
      <div className="flex min-h-screen-safe items-center justify-center p-6">
        <div className="text-sm font-medium" style={{ color: "var(--ink-muted)" }}>
          正在加载 T-Echo 双语手册…
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen-safe pb-48">
      {/* Persistent native HTMLAudioElements (main narration + term sprite + vocab/phrase sprite) */}
      <audio ref={player.audioRef} preload="metadata" playsInline className="hidden" />
      <audio
        ref={termPronouncer.termAudioRef}
        preload="metadata"
        playsInline
        className="hidden"
      />
      <audio
        ref={termPronouncer.vocabAudioRef}
        preload="metadata"
        playsInline
        className="hidden"
      />

      <TopBar
        chapterOrder={chapter.order}
        chapterTitleZh={chapter.title_zh}
        chapterTitleEn={chapter.title_en}
        readingMode={prefs.readingMode}
        onReadingModeChange={(mode: ReadingMode) =>
          setPrefs((p) => ({ ...p, readingMode: mode }))
        }
        theme={prefs.theme}
        onToggleTheme={() =>
          setPrefs((p) => ({ ...p, theme: p.theme === "light" ? "dark" : "light" }))
        }
        fontSize={prefs.fontSize}
        onCycleFontSize={cycleFontSize}
        onOpenToc={() => setTocOpen(true)}
        onOpenGlossary={() => {
          setGlossaryInitialQuery("");
          setGlossaryOpen(true);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        starredCount={starredTermIds.length}
      />

      <main className="mx-auto max-w-3xl px-3.5 pt-4 sm:px-5">
        {chapterSwitchError && (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
            style={{ backgroundColor: "var(--accent-amber-bg)", color: "var(--accent-amber)" }}
          >
            <span>{chapterSwitchError}</span>
            <button
              type="button"
              onClick={() => setChapterSwitchError(null)}
              className="shrink-0 cursor-pointer rounded-md px-2 py-0.5 font-semibold"
              style={{ backgroundColor: "var(--bg-surface)", color: "var(--ink-primary)" }}
            >
              知道了
            </button>
          </div>
        )}
        {chapterLoading && (
          <div
            className="mb-3 rounded-xl px-3 py-2 text-center text-xs font-medium"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent-primary)" }}
          >
            正在切换章节…
          </div>
        )}

        {/* Chapter Hero Cover Card */}
        <section
          className="mb-6 overflow-hidden rounded-3xl border"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {chapter.cover_image && (
            <div className="relative h-44 w-full overflow-hidden sm:h-56">
              <img
                src={contentUrl(chapter.cover_image)}
                alt={chapter.title_en}
                className="h-full w-full object-cover"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(to top, rgba(17,22,19,0.88) 0%, rgba(17,22,19,0.25) 55%, transparent 100%)",
                }}
              />
              <div className="absolute bottom-3.5 left-4 right-4 text-white">
                <div
                  className="text-xs font-semibold uppercase tracking-widest"
                  style={{ color: "#6ee7b7" }}
                >
                  T-Echo · {book.title_en} · Chapter {chapter.order}
                </div>
                <h1 className="mt-0.5 text-xl font-bold leading-tight sm:text-2xl">
                  {chapter.title_en}
                </h1>
                <div className="mt-0.5 text-sm text-white/85">{chapter.title_zh}</div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
            <div
              className="flex flex-wrap items-center gap-3"
              style={{ color: "var(--ink-secondary)" }}
            >
              <span className="inline-flex items-center gap-1">
                <BookOpenText
                  size={15}
                  style={{ color: "var(--accent-primary)" }}
                  aria-hidden="true"
                />
                原书 p.{chapter.page_range_en}
              </span>
              <span className="tabular-nums inline-flex items-center gap-1">
                <Headphones
                  size={15}
                  style={{ color: "var(--accent-primary)" }}
                  aria-hidden="true"
                />
                约 {Math.max(1, Math.round((manifestEntry.duration_ms || 0) / 60000))} 分钟 ·{" "}
                {manifestEntry.word_count_en.toLocaleString()} 词
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                const firstPlayable = chapter.blocks.find((b) => Boolean(b.audio));
                if (firstPlayable) player.playBlock(firstPlayable);
              }}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-white"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              <SpeakerHigh size={15} weight="fill" aria-hidden="true" />
              从头开始听读
            </button>
          </div>
        </section>

        {/* Quick tip banner */}
        <p
          className="mb-4 rounded-xl px-3.5 py-2 text-xs leading-relaxed"
          style={{
            backgroundColor: "var(--bg-muted)",
            color: "var(--ink-secondary)",
          }}
        >
          提示：单击英文句子即可跟读，
          {prefs.lookupTrigger === "longpress" ? "长按" : "双击"}
          任意单词或短语可查释义并听发音（可在右上角设置切换）；带
          <span className="term-inline mx-0.5">虚线下划线</span>
          的专业术语轻点即可查看。
        </p>

        {/* Bilingual content stream */}
        <div className="space-y-1" {...lookupGesture.gestureHandlers}>
          {chapter.blocks.map((block) => {
            const isActive = player.activeBlock?.block_id === block.block_id;
            const matchedTerms = (block.term_ids || [])
              .map((id) => termMap.get(id))
              .filter((x): x is TermEntry => Boolean(x));

            const isBlockOrSentenceLooping =
              player.loopBlockId === block.block_id ||
              (player.loopUnitId !== null && player.loopUnitId.startsWith(`${block.block_id}:`));

            const activeTermId =
              activeLookupAnchor?.target.kind === "term"
                ? activeLookupAnchor.target.term.id
                : null;
            const blockHighlight =
              activeHighlight?.blockId === block.block_id ? activeHighlight : null;

            return (
              <ContentBlockCard
                key={block.block_id}
                block={block}
                isActive={isActive}
                isPlaying={isActive && player.isPlaying}
                isLooping={isBlockOrSentenceLooping}
                practiceMode={practiceMode}
                activeSentenceIdx={isActive ? player.activeSentenceIdx : -1}
                readingMode={prefs.readingMode}
                bilingualLayout={prefs.bilingualLayout}
                fontSize={prefs.fontSize}
                matchedTerms={matchedTerms}
                termMatcher={termMatcher}
                activeTermId={activeTermId}
                activeHighlight={blockHighlight}
                lookupTrigger={prefs.lookupTrigger}
                onPlayBlock={handlePlayBlockGuarded}
                onPlayableClick={lookupGesture.handlePlayableClick}
                onOpenFigure={setLightboxFigure}
                onSelectTerm={handleSelectTerm}
              />
            );
          })}
        </div>
      </main>

      {/* Non-obstructive mini floating popover anchored near clicked term or looked-up word/phrase */}
      <TermPopover
        anchor={activeLookupAnchor}
        starredIds={starredTermIds}
        speakingId={termPronouncer.speakingTermId}
        onClose={handleClosePopover}
        onSpeakTerm={termPronouncer.speakTerm}
        onSpeakVocab={termPronouncer.speakVocab}
        onToggleStar={toggleStarTerm}
        onOpenInGlossary={handleOpenInGlossary}
      />

      <AudioDock
        activeSection={player.activeSection}
        sections={manifestEntry.audio_sections}
        isPlaying={player.isPlaying}
        isBuffering={player.isBuffering}
        currentTimeMs={player.currentTimeMs}
        durationMs={player.durationMs}
        playbackRate={prefs.playbackRate}
        practiceMode={practiceMode}
        shadowPause={prefs.shadowPause}
        shadowPauseSec={prefs.shadowPauseSec}
        sentenceControlsActive={sentenceControlsActive}
        shadowCountdownMs={player.shadowCountdownMs}
        needsUserTapResume={player.needsUserTapResume}
        audioError={player.audioError}
        showReturnToActive={showReturnToActive}
        onTogglePlay={player.togglePlayPause}
        onResumeAfterBlock={player.resumeAfterAutoplayBlock}
        onSeekMs={player.seekMs}
        onStepPrev={() =>
          sentenceControlsActive ? player.stepSentence(-1) : player.stepBlock(-1)
        }
        onStepNext={() =>
          sentenceControlsActive ? player.stepSentence(1) : player.stepBlock(1)
        }
        onReplaySentence={player.replayCurrentSentence}
        onChangePracticeMode={setPracticeMode}
        onChangeShadowPause={(shadowPause: ShadowPauseMode) =>
          setPrefs((p) => ({ ...p, shadowPause }))
        }
        onChangeShadowPauseSec={(sec: number) =>
          setPrefs((p) => ({
            ...p,
            shadowPause: "custom",
            shadowPauseSec: clampShadowPauseSec(sec),
          }))
        }
        onSkipShadowPause={player.skipShadowPause}
        onChangeSpeed={player.setSpeed}
        onSelectSection={(sid) => {
          const sec = chapter.sections.find((s) => s.section_id === sid);
          if (sec) handleJumpToSection(sid, sec.first_block_id);
        }}
        onReturnToActive={() => {
          if (player.activeBlock) {
            scrollToActiveTarget(player.activeBlock.block_id, player.activeUnit?.domId, true);
          }
        }}
      />

      <TocDrawer
        open={tocOpen}
        onClose={() => setTocOpen(false)}
        book={book}
        chapter={chapter}
        manifestEntry={manifestEntry}
        activeSectionId={player.activeSectionId}
        offlineStatus={offlineStatus}
        downloadingProgress={
          downloadingState && downloadingState.chapterKey === activeChapterKey
            ? { done: downloadingState.done, total: downloadingState.total }
            : null
        }
        authEnabled={authEnabled}
        onSelectChapter={handleSelectChapter}
        onJumpToSection={handleJumpToSection}
        onDownloadOffline={handleDownloadOffline}
        onClearOffline={handleClearOffline}
        onLogout={handleLogout}
      />

      <GlossaryDrawer
        open={glossaryOpen}
        onClose={() => setGlossaryOpen(false)}
        chapterId={chapter.chapter_id}
        terms={terms}
        vocabEntries={vocabData?.entries ?? []}
        starredIds={starredTermIds}
        speakingTermId={termPronouncer.speakingTermId}
        onToggleStar={toggleStarTerm}
        onSpeakTerm={termPronouncer.speakTerm}
        onSpeakVocab={termPronouncer.speakVocab}
        initialQuery={glossaryInitialQuery}
      />

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        bilingualLayout={prefs.bilingualLayout}
        onBilingualLayoutChange={(layout: BilingualLayout) =>
          setPrefs((p) => ({ ...p, bilingualLayout: layout }))
        }
        readingMode={prefs.readingMode}
        onReadingModeChange={(mode: ReadingMode) =>
          setPrefs((p) => ({ ...p, readingMode: mode }))
        }
        fontSize={prefs.fontSize}
        onFontSizeChange={(size) => setPrefs((p) => ({ ...p, fontSize: size }))}
        theme={prefs.theme}
        onThemeChange={(theme: ThemeMode) => setPrefs((p) => ({ ...p, theme }))}
        autoFollow={prefs.autoFollow}
        onAutoFollowChange={(autoFollow: boolean) =>
          setPrefs((p) => ({ ...p, autoFollow }))
        }
        lookupTrigger={prefs.lookupTrigger}
        onLookupTriggerChange={(lookupTrigger: LookupTriggerMode) =>
          setPrefs((p) => ({ ...p, lookupTrigger }))
        }
        lookupAutoSpeak={prefs.lookupAutoSpeak}
        onLookupAutoSpeakChange={(lookupAutoSpeak: boolean) =>
          setPrefs((p) => ({ ...p, lookupAutoSpeak }))
        }
        shadowPause={prefs.shadowPause}
        onShadowPauseChange={(shadowPause: ShadowPauseMode) =>
          setPrefs((p) => ({ ...p, shadowPause }))
        }
        shadowPauseSec={prefs.shadowPauseSec}
        onShadowPauseSecChange={(sec: number) =>
          setPrefs((p) => ({
            ...p,
            shadowPause: "custom",
            shadowPauseSec: clampShadowPauseSec(sec),
          }))
        }
        shadowRepeats={prefs.shadowRepeats}
        onShadowRepeatsChange={(shadowRepeats: ShadowRepeats) =>
          setPrefs((p) => ({ ...p, shadowRepeats }))
        }
      />

      <FigureLightbox
        figure={lightboxFigure}
        onClose={() => setLightboxFigure(null)}
      />
    </div>
  );
}
