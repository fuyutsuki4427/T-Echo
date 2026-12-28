import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpenText, Headphones, SpeakerHigh } from "@phosphor-icons/react";
import type {
  BilingualLayout,
  ChapterData,
  ChapterManifestEntry,
  ContentBlock,
  Manifest,
  ReadingMode,
  TermEntry,
  TermsData,
  ThemeMode,
} from "./types";
import {
  clearChapterOffline,
  contentUrl,
  downloadChapterOffline,
  getChapterOfflineStatus,
  loadPrefs,
  loadStarredTerms,
  savePrefs,
  saveStarredTerms,
  type OfflineStatus,
  type ReaderPrefs,
} from "./lib/storage";
import { compileTermMatcher } from "./lib/termMatcher";
import { useAudioPlayer } from "./hooks/useAudioPlayer";
import { useTermPronouncer } from "./hooks/useTermPronouncer";
import { TopBar } from "./components/TopBar";
import { ContentBlockCard } from "./components/ContentBlockCard";
import { AudioDock } from "./components/AudioDock";
import { TocDrawer } from "./components/TocDrawer";
import { GlossaryDrawer } from "./components/GlossaryDrawer";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { FigureLightbox } from "./components/FigureLightbox";
import { TermPopover, type ActiveTermAnchor } from "./components/TermPopover";
import { LoginGate } from "./components/LoginGate";

export default function App() {
  const [prefs, setPrefs] = useState<ReaderPrefs>(loadPrefs);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [chapter, setChapter] = useState<ChapterData | null>(null);
  const [terms, setTerms] = useState<TermEntry[]>([]);
  const [termsAudioUrl, setTermsAudioUrl] = useState<string | undefined>(undefined);
  const [starredTermIds, setStarredTermIds] = useState<string[]>(loadStarredTerms);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [authEnabled, setAuthEnabled] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [tocOpen, setTocOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [glossaryInitialQuery, setGlossaryInitialQuery] = useState("");
  const [activeTermAnchor, setActiveTermAnchor] = useState<ActiveTermAnchor | null>(null);
  const [lightboxFigure, setLightboxFigure] = useState<ContentBlock | null>(null);

  const [offlineStatus, setOfflineStatus] = useState<OfflineStatus>({
    supported: false,
    cachedCount: 0,
    totalCount: 0,
    isComplete: false,
  });
  const [downloadingProgress, setDownloadingProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const [showReturnToActive, setShowReturnToActive] = useState(false);
  const userScrolledRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);
  const lastPopoverCloseRef = useRef<number>(0);

  // Sync theme to document root
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    savePrefs(prefs);
  }, [prefs]);

  // Check optional server auth gate, then load manifest, active chapter, and terms
  useEffect(() => {
    let cancelled = false;
    async function init() {
      setLoadError(null);
      try {
        // Probe auth status when served behind T-Echo Nginx/Auth gateway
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
        setManifest(mData);

        const book = mData.books[0];
        const chEntry = book.chapters[0];

        const [chResp, termsResp] = await Promise.all([
          fetch(contentUrl(chEntry.chapter_url), {
            cache: "no-cache",
            credentials: "same-origin",
          }),
          fetch(contentUrl(book.terms_url), {
            cache: "no-cache",
            credentials: "same-origin",
          }),
        ]);
        if (chResp.status === 401 || termsResp.status === 401) {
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
          : { book_id: book.book_id, terms: [] };

        if (cancelled) return;
        setChapter(chData);
        setTerms(termsData.terms);
        setTermsAudioUrl(termsData.terms_audio_url);

        const status = await getChapterOfflineStatus(
          chEntry,
          chData,
          book.terms_url,
          termsData.terms_audio_url
        );
        if (!cancelled) setOfflineStatus(status);
      } catch (err) {
        if (!cancelled) {
          setAuthChecked(true);
          setLoadError(err instanceof Error ? err.message : "内容加载失败");
        }
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  const book = manifest?.books[0] ?? null;
  const manifestEntry: ChapterManifestEntry | null = book?.chapters[0] ?? null;

  const termMap = useMemo(() => {
    const m = new Map<string, TermEntry>();
    for (const t of terms) m.set(t.id, t);
    return m;
  }, [terms]);

  const termMatcher = useMemo(
    () => compileTermMatcher(terms, chapter?.chapter_id ?? "ch06"),
    [terms, chapter?.chapter_id]
  );

  const handlePlaybackRateChange = useCallback((rate: number) => {
    setPrefs((p) => ({ ...p, playbackRate: rate }));
  }, []);

  const player = useAudioPlayer({
    chapter,
    audioSections: manifestEntry?.audio_sections ?? [],
    playbackRate: prefs.playbackRate,
    onPlaybackRateChange: handlePlaybackRateChange,
  });

  const pauseMainAudio = useCallback(() => {
    const el = player.audioRef.current;
    if (el && !el.paused) {
      el.pause();
    }
  }, [player.audioRef]);

  const termPronouncer = useTermPronouncer({
    termsAudioUrl,
    onBeforeSpeak: pauseMainAudio,
  });

  // Track user manual scrolling so auto-scroll doesn't fight them
  useEffect(() => {
    const onScroll = () => {
      userScrolledRef.current = true;
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = window.setTimeout(() => {
        userScrolledRef.current = false;
      }, 4500);

      if (player.activeBlock) {
        const el = document.getElementById(`block-${player.activeBlock.block_id}`);
        if (el) {
          const rect = el.getBoundingClientRect();
          const inView = rect.top >= 60 && rect.bottom <= window.innerHeight - 130;
          setShowReturnToActive(!inView && player.isPlaying);
        }
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [player.activeBlock, player.isPlaying]);

  // Smooth auto-scroll to active block while playing
  const scrollToBlock = useCallback((blockId: string, force = false) => {
    if (!force && userScrolledRef.current) return;
    const el = document.getElementById(`block-${blockId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setShowReturnToActive(false);
    }
  }, []);

  const prevActiveBlockRef = useRef<string | null>(null);
  useEffect(() => {
    const id = player.activeBlock?.block_id ?? null;
    if (id && id !== prevActiveBlockRef.current && player.isPlaying && prefs.autoFollow) {
      prevActiveBlockRef.current = id;
      scrollToBlock(id, false);
    }
  }, [player.activeBlock, player.isPlaying, prefs.autoFollow, scrollToBlock]);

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

  const handleClosePopover = useCallback(() => {
    lastPopoverCloseRef.current = Date.now();
    setActiveTermAnchor(null);
  }, []);

  const handleSelectTerm = useCallback((term: TermEntry, rect: DOMRect) => {
    setActiveTermAnchor((prev) => {
      if (
        prev &&
        prev.term.id === term.id &&
        Math.abs(prev.rect.top - rect.top) < 4 &&
        Math.abs(prev.rect.left - rect.left) < 4
      ) {
        return null;
      }
      return {
        term,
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
  }, []);

  const handleOpenTermInGlossary = useCallback((term: TermEntry) => {
    setActiveTermAnchor(null);
    setGlossaryInitialQuery(term.en);
    setGlossaryOpen(true);
  }, []);

  const handleDownloadOffline = useCallback(async () => {
    if (!manifestEntry || !chapter || !book) return;
    setDownloadingProgress({ done: 0, total: 1 });
    try {
      await downloadChapterOffline(
        manifestEntry,
        chapter,
        book.terms_url,
        (done, total) => {
          setDownloadingProgress({ done, total });
        },
        termsAudioUrl
      );
      const status = await getChapterOfflineStatus(
        manifestEntry,
        chapter,
        book.terms_url,
        termsAudioUrl
      );
      setOfflineStatus(status);
    } finally {
      setDownloadingProgress(null);
    }
  }, [manifestEntry, chapter, book, termsAudioUrl]);

  const handleClearOffline = useCallback(async () => {
    if (!manifestEntry || !chapter || !book) return;
    await clearChapterOffline(manifestEntry, chapter, book.terms_url, termsAudioUrl);
    const status = await getChapterOfflineStatus(
      manifestEntry,
      chapter,
      book.terms_url,
      termsAudioUrl
    );
    setOfflineStatus(status);
  }, [manifestEntry, chapter, book, termsAudioUrl]);

  const handleJumpToSection = useCallback(
    (sectionId: string, firstBlockId: string) => {
      player.selectSection(sectionId, true);
      window.setTimeout(() => scrollToBlock(firstBlockId, true), 80);
    },
    [player, scrollToBlock]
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
    setActiveTermAnchor(null);
    try {
      await fetch("/api/logout", { method: "POST", credentials: "same-origin" });
    } catch {
      // ignore network error on logout
    }
    setManifest(null);
    setChapter(null);
    setTerms([]);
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
      <div className="flex min-h-dvh flex-col items-center justify-center p-6 text-center">
        <div
          className="max-w-md rounded-2xl border p-6"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <h1 className="text-lg font-bold">内容尚未就绪</h1>
          <p className="mt-2 text-sm" style={{ color: "var(--ink-secondary)" }}>
            {loadError}
          </p>
        </div>
      </div>
    );
  }

  if (!authChecked || !chapter || !manifestEntry || !book) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <div className="text-sm font-medium" style={{ color: "var(--ink-muted)" }}>
          正在加载 T-Echo 双语手册…
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh pb-44">
      {/* Persistent native HTMLAudioElements (main chapter narration + single-term pronunciation sprite) */}
      <audio ref={player.audioRef} preload="metadata" playsInline className="hidden" />
      <audio
        ref={termPronouncer.termAudioRef}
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
                <div className="text-xs font-semibold uppercase tracking-widest text-emerald-300">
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
          提示：点击任意英文句子即可跟读；带<span className="term-inline mx-0.5">虚线下划线</span>
          的专业术语可点开迷你悬浮窗查看释义并单独听发音。
        </p>

        {/* Bilingual content stream */}
        <div className="space-y-1">
          {chapter.blocks.map((block) => {
            const isActive = player.activeBlock?.block_id === block.block_id;
            const matchedTerms = (block.term_ids || [])
              .map((id) => termMap.get(id))
              .filter((x): x is TermEntry => Boolean(x));

            return (
              <ContentBlockCard
                key={block.block_id}
                block={block}
                isActive={isActive}
                isPlaying={isActive && player.isPlaying}
                isLooping={player.loopBlockId === block.block_id}
                activeSentenceIdx={isActive ? player.activeSentenceIdx : -1}
                readingMode={prefs.readingMode}
                bilingualLayout={prefs.bilingualLayout}
                fontSize={prefs.fontSize}
                matchedTerms={matchedTerms}
                termMatcher={termMatcher}
                activeTermId={activeTermAnchor?.term.id ?? null}
                onPlayBlock={handlePlayBlockGuarded}
                onOpenFigure={setLightboxFigure}
                onSelectTerm={handleSelectTerm}
              />
            );
          })}
        </div>
      </main>

      {/* Non-obstructive mini floating popover anchored near clicked term */}
      <TermPopover
        anchor={activeTermAnchor}
        isStarred={
          activeTermAnchor ? starredTermIds.includes(activeTermAnchor.term.id) : false
        }
        isSpeaking={
          activeTermAnchor ? termPronouncer.speakingTermId === activeTermAnchor.term.id : false
        }
        onClose={handleClosePopover}
        onSpeak={termPronouncer.speakTerm}
        onToggleStar={toggleStarTerm}
        onOpenInGlossary={handleOpenTermInGlossary}
      />

      <AudioDock
        activeSection={player.activeSection}
        sections={manifestEntry.audio_sections}
        isPlaying={player.isPlaying}
        isBuffering={player.isBuffering}
        currentTimeMs={player.currentTimeMs}
        durationMs={player.durationMs}
        playbackRate={prefs.playbackRate}
        isLooping={Boolean(player.loopBlockId)}
        audioError={player.audioError}
        showReturnToActive={showReturnToActive}
        onTogglePlay={player.togglePlayPause}
        onSeekMs={player.seekMs}
        onStepBlock={player.stepBlock}
        onToggleLoop={player.toggleLoopActiveBlock}
        onChangeSpeed={player.setSpeed}
        onSelectSection={(sid) => {
          const sec = chapter.sections.find((s) => s.section_id === sid);
          if (sec) handleJumpToSection(sid, sec.first_block_id);
        }}
        onReturnToActive={() => {
          if (player.activeBlock) scrollToBlock(player.activeBlock.block_id, true);
        }}
      />

      <TocDrawer
        open={tocOpen}
        onClose={() => setTocOpen(false)}
        chapter={chapter}
        manifestEntry={manifestEntry}
        activeSectionId={player.activeSectionId}
        offlineStatus={offlineStatus}
        downloadingProgress={downloadingProgress}
        authEnabled={authEnabled}
        onJumpToSection={handleJumpToSection}
        onDownloadOffline={handleDownloadOffline}
        onClearOffline={handleClearOffline}
        onLogout={handleLogout}
      />

      <GlossaryDrawer
        open={glossaryOpen}
        onClose={() => setGlossaryOpen(false)}
        terms={terms}
        starredIds={starredTermIds}
        speakingTermId={termPronouncer.speakingTermId}
        onToggleStar={toggleStarTerm}
        onSpeakTerm={termPronouncer.speakTerm}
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
      />

      <FigureLightbox
        figure={lightboxFigure}
        onClose={() => setLightboxFigure(null)}
      />
    </div>
  );
}
