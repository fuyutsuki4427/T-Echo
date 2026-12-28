import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AudioSectionMeta,
  ChapterData,
  ContentBlock,
  PracticeMode,
  ShadowPauseMode,
  ShadowRepeats,
} from "../types";
import { contentUrl, loadProgress, saveProgress } from "../lib/storage";
import { clampPlaybackRate } from "../lib/playbackRate";
import {
  buildChapterSentenceTimeline,
  type SentencePlaybackUnit,
} from "../lib/sentencePairs";

interface UseAudioPlayerOptions {
  bookId: string;
  chapter: ChapterData | null;
  audioSections: AudioSectionMeta[];
  playbackRate: number;
  practiceMode: PracticeMode;
  shadowPause: ShadowPauseMode;
  shadowRepeats: ShadowRepeats;
  sentenceStepDefault: boolean;
  onPlaybackRateChange: (rate: number) => void;
}

interface ShadowRuntime {
  unitId: string | null;
  playedCount: number;
  pausedUntil: number | null;
  timerId: number | null;
  nextAction: "replay" | "advance" | null;
  targetUnit: SentencePlaybackUnit | null;
  lastTriggeredUnitKey: string | null;
}

function computeShadowPauseMs(
  unit: SentencePlaybackUnit,
  pauseMode: ShadowPauseMode,
  playbackRate: number
): number {
  if (pauseMode === "short") return 1500;
  if (pauseMode === "long") return 4000;
  const rawDuration = Math.max(800, unit.endMs - unit.startMs);
  const scaled = Math.round(rawDuration / Math.max(0.6, playbackRate));
  return Math.max(1400, Math.min(6000, scaled));
}

export function useAudioPlayer({
  bookId,
  chapter,
  audioSections,
  playbackRate,
  practiceMode,
  shadowPause,
  shadowRepeats,
  sentenceStepDefault,
  onPlaybackRateChange,
}: UseAudioPlayerOptions) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string>("");
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [loopBlockId, setLoopBlockId] = useState<string | null>(null);
  const [loopUnitId, setLoopUnitId] = useState<string | null>(null);
  const [shadowCountdownMs, setShadowCountdownMs] = useState<number | null>(null);
  const [needsUserTapResume, setNeedsUserTapResume] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const pendingSeekRef = useRef<{ secId: string; ms: number; autoPlay: boolean } | null>(null);
  const loopBlockRef = useRef<ContentBlock | null>(null);
  const loopUnitRef = useRef<SentencePlaybackUnit | null>(null);
  const practiceModeRef = useRef<PracticeMode>(practiceMode);
  const shadowPauseRef = useRef<ShadowPauseMode>(shadowPause);
  const shadowRepeatsRef = useRef<ShadowRepeats>(shadowRepeats);
  const playbackRateRef = useRef<number>(playbackRate);
  const lastSaveRef = useRef<number>(0);

  const shadowRef = useRef<ShadowRuntime>({
    unitId: null,
    playedCount: 0,
    pausedUntil: null,
    timerId: null,
    nextAction: null,
    targetUnit: null,
    lastTriggeredUnitKey: null,
  });

  practiceModeRef.current = practiceMode;
  shadowPauseRef.current = shadowPause;
  shadowRepeatsRef.current = shadowRepeats;
  playbackRateRef.current = playbackRate;

  // Playable blocks & chapter-wide logical sentence timeline
  const playableBlocks = useMemo(
    () => (chapter ? chapter.blocks.filter((b) => Boolean(b.audio)) : []),
    [chapter]
  );

  const sentenceTimeline = useMemo(
    () => (chapter ? buildChapterSentenceTimeline(chapter.blocks) : []),
    [chapter]
  );

  const unitById = useMemo(() => {
    const m = new Map<string, SentencePlaybackUnit>();
    for (const u of sentenceTimeline) m.set(u.unitId, u);
    return m;
  }, [sentenceTimeline]);

  const sectionMap = useMemo(() => {
    const m = new Map<string, AudioSectionMeta>();
    for (const s of audioSections) m.set(s.section_id, s);
    return m;
  }, [audioSections]);

  const activeSection = activeSectionId ? sectionMap.get(activeSectionId) ?? null : null;

  // Locate active block, sentence index, and logical sentence unit for current section & timestamp
  const { activeBlock, activeSentenceIdx, activeUnit } = useMemo(() => {
    if (!chapter || !activeSectionId) {
      return {
        activeBlock: null as ContentBlock | null,
        activeSentenceIdx: -1,
        activeUnit: null as SentencePlaybackUnit | null,
      };
    }
    const secBlocks = playableBlocks.filter((b) => b.audio?.section_id === activeSectionId);
    if (secBlocks.length === 0) {
      return {
        activeBlock: null as ContentBlock | null,
        activeSentenceIdx: -1,
        activeUnit: null as SentencePlaybackUnit | null,
      };
    }

    let found: ContentBlock | null = null;
    for (const b of secBlocks) {
      const a = b.audio!;
      if (currentTimeMs >= a.start_ms - 80 && currentTimeMs <= a.end_ms + 120) {
        found = b;
        break;
      }
    }
    if (!found) {
      for (let i = secBlocks.length - 1; i >= 0; i--) {
        if (currentTimeMs >= secBlocks[i].audio!.start_ms) {
          found = secBlocks[i];
          break;
        }
      }
    }
    if (!found) found = secBlocks[0];

    let sIdx = -1;
    if (found?.audio?.sentences) {
      for (const s of found.audio.sentences) {
        if (currentTimeMs >= s.start_ms - 60 && currentTimeMs <= s.end_ms + 80) {
          sIdx = s.idx;
          break;
        }
      }
    }

    let matchedUnit: SentencePlaybackUnit | null = null;
    if (found) {
      const blockUnits = sentenceTimeline.filter((u) => u.blockId === found!.block_id);
      if (sIdx >= 0) {
        matchedUnit = blockUnits.find((u) => u.sentenceIndices.includes(sIdx)) ?? null;
      }
      if (!matchedUnit && blockUnits.length > 0) {
        for (let i = blockUnits.length - 1; i >= 0; i--) {
          if (currentTimeMs >= blockUnits[i].startMs - 60) {
            matchedUnit = blockUnits[i];
            break;
          }
        }
        if (!matchedUnit) matchedUnit = blockUnits[0];
      }
    }

    return { activeBlock: found, activeSentenceIdx: sIdx, activeUnit: matchedUnit };
  }, [chapter, activeSectionId, playableBlocks, sentenceTimeline, currentTimeMs]);

  const activeUnitRef = useRef<SentencePlaybackUnit | null>(null);
  activeUnitRef.current = activeUnit;

  const cancelShadowTimer = useCallback((resetRepeatCount = false) => {
    const rt = shadowRef.current;
    if (rt.timerId !== null) {
      window.clearInterval(rt.timerId);
      rt.timerId = null;
    }
    rt.pausedUntil = null;
    rt.nextAction = null;
    rt.targetUnit = null;
    if (resetRepeatCount) {
      rt.playedCount = 0;
      rt.lastTriggeredUnitKey = null;
    }
    setShadowCountdownMs(null);
  }, []);

  // Sync loop targets with practiceMode changes
  useEffect(() => {
    if (practiceMode !== "shadow") {
      cancelShadowTimer(true);
    }
    if (practiceMode === "block_loop") {
      setLoopUnitId(null);
      setLoopBlockId((prev) => prev || activeBlock?.block_id || null);
    } else if (practiceMode === "sentence_loop") {
      setLoopBlockId(null);
      setLoopUnitId((prev) => prev || activeUnit?.unitId || null);
    } else {
      setLoopBlockId(null);
      setLoopUnitId(null);
    }
  }, [practiceMode, activeBlock?.block_id, activeUnit?.unitId, cancelShadowTimer]);

  useEffect(() => {
    if (!loopBlockId || !chapter) {
      loopBlockRef.current = null;
      return;
    }
    loopBlockRef.current = chapter.blocks.find((b) => b.block_id === loopBlockId) ?? null;
  }, [loopBlockId, chapter]);

  useEffect(() => {
    if (!loopUnitId) {
      loopUnitRef.current = null;
      return;
    }
    loopUnitRef.current = unitById.get(loopUnitId) ?? null;
  }, [loopUnitId, unitById]);

  // Cleanup shadow timer on unmount
  useEffect(() => () => cancelShadowTimer(true), [cancelShadowTimer]);

  // Apply playbackRate + preservesPitch (critical on iOS Safari & Android Chrome)
  const applyRate = useCallback((el: HTMLAudioElement, rate: number) => {
    el.playbackRate = rate;
    el.defaultPlaybackRate = rate;
    if ("preservesPitch" in el) {
      el.preservesPitch = true;
    }
    const anyEl = el as unknown as {
      webkitPreservesPitch?: boolean;
      mozPreservesPitch?: boolean;
    };
    if ("webkitPreservesPitch" in anyEl) anyEl.webkitPreservesPitch = true;
    if ("mozPreservesPitch" in anyEl) anyEl.mozPreservesPitch = true;
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      applyRate(audioRef.current, playbackRate);
    }
  }, [playbackRate, applyRate]);

  const handleAutoplayRejection = useCallback((err?: unknown) => {
    setIsPlaying(false);
    setIsBuffering(false);
    setNeedsUserTapResume(true);
    const name = err instanceof Error ? err.name : "";
    if (name === "NotAllowedError") {
      setAudioError(null);
    }
  }, []);

  const attemptPlay = useCallback(
    (el: HTMLAudioElement, fromUserGesture: boolean) => {
      applyRate(el, playbackRateRef.current);
      return el
        .play()
        .then(() => {
          setNeedsUserTapResume(false);
          setAudioError(null);
        })
        .catch((err) => {
          if (fromUserGesture) {
            setIsPlaying(false);
            setIsBuffering(false);
            setNeedsUserTapResume(true);
            const msg = err instanceof Error ? err.message : "";
            if (msg && err?.name !== "NotAllowedError") {
              setAudioError(msg);
            }
          } else {
            handleAutoplayRejection(err);
          }
        });
    },
    [applyRate, handleAutoplayRejection]
  );

  // Initialize chapter & restore last saved progress
  useEffect(() => {
    if (!chapter || audioSections.length === 0) return;
    cancelShadowTimer(true);
    setNeedsUserTapResume(false);
    setAudioError(null);

    const saved = loadProgress(chapter.chapter_id, bookId);
    const targetSec =
      saved && sectionMap.has(saved.sectionId)
        ? sectionMap.get(saved.sectionId)!
        : audioSections[0];
    setActiveSectionId(targetSec.section_id);
    setDurationMs(targetSec.duration_ms);
    const startMs = saved && saved.sectionId === targetSec.section_id ? saved.timeMs : 0;
    setCurrentTimeMs(startMs);
    pendingSeekRef.current = { secId: targetSec.section_id, ms: startMs, autoPlay: false };

    const el = audioRef.current;
    if (el) {
      el.pause();
      el.src = contentUrl(targetSec.audio_url);
      el.load();
    }
  }, [bookId, chapter, audioSections, sectionMap, cancelShadowTimer]);

  const loadAndSeek = useCallback(
    (sectionId: string, ms: number, autoPlay: boolean, fromUserGesture = true) => {
      const el = audioRef.current;
      const sec = sectionMap.get(sectionId);
      if (!el || !sec) return;
      setAudioError(null);
      if (fromUserGesture) setNeedsUserTapResume(false);

      const targetSrc = contentUrl(sec.audio_url);
      const isSameSrc = el.currentSrc.endsWith(targetSrc) && el.readyState >= 1;

      if (isSameSrc) {
        el.currentTime = Math.max(0, ms / 1000);
        setCurrentTimeMs(ms);
        if (autoPlay) {
          void attemptPlay(el, fromUserGesture);
        }
        return;
      }

      // Switch section audio source (preserve user gesture by calling play() synchronously when possible)
      setActiveSectionId(sectionId);
      setDurationMs(sec.duration_ms);
      setCurrentTimeMs(ms);
      setIsBuffering(autoPlay);
      pendingSeekRef.current = { secId: sectionId, ms, autoPlay };
      el.src = targetSrc;
      el.load();
      applyRate(el, playbackRateRef.current);
      if (autoPlay) {
        el.play()
          .then(() => {
            setNeedsUserTapResume(false);
          })
          .catch(() => {
            // Will retry cleanly in onLoadedMetadata; if blocked there, needsUserTapResume will surface
          });
      }
    },
    [sectionMap, applyRate, attemptPlay]
  );

  const executeShadowNext = useCallback(
    (fromUserGesture = false) => {
      const rt = shadowRef.current;
      const action = rt.nextAction;
      const target = rt.targetUnit;
      cancelShadowTimer(false);
      if (!action || !target) return;

      if (action === "replay") {
        rt.lastTriggeredUnitKey = null;
        loadAndSeek(target.sectionId, target.startMs, true, fromUserGesture);
        return;
      }

      // Advance to next sentence unit in timeline
      const idx = sentenceTimeline.findIndex((u) => u.unitId === target.unitId);
      const nextUnit = idx >= 0 && idx + 1 < sentenceTimeline.length ? sentenceTimeline[idx + 1] : null;
      rt.playedCount = 0;
      rt.lastTriggeredUnitKey = null;
      if (nextUnit) {
        rt.unitId = nextUnit.unitId;
        loadAndSeek(nextUnit.sectionId, nextUnit.startMs, true, fromUserGesture);
      } else {
        setIsPlaying(false);
      }
    },
    [cancelShadowTimer, loadAndSeek, sentenceTimeline]
  );

  const checkPlaybackBoundaries = useCallback(
    (el: HTMLAudioElement, ms: number): boolean => {
      const mode = practiceModeRef.current;

      if (mode === "sentence_loop") {
        const loopUnit = loopUnitRef.current || activeUnitRef.current;
        if (
          loopUnit &&
          loopUnit.sectionId === activeSectionId &&
          ms >= loopUnit.endMs - 30
        ) {
          el.currentTime = loopUnit.startMs / 1000;
          setCurrentTimeMs(loopUnit.startMs);
          return true;
        }
      }

      if (mode === "block_loop") {
        const loopTarget = loopBlockRef.current;
        if (
          loopTarget?.audio &&
          loopTarget.audio.section_id === activeSectionId &&
          ms >= loopTarget.audio.end_ms - 35
        ) {
          el.currentTime = loopTarget.audio.start_ms / 1000;
          setCurrentTimeMs(loopTarget.audio.start_ms);
          return true;
        }
      }

      if (mode === "shadow") {
        const unit = activeUnitRef.current;
        const rt = shadowRef.current;
        if (
          unit &&
          unit.sectionId === activeSectionId &&
          rt.pausedUntil === null &&
          ms >= unit.endMs - 30
        ) {
          const triggerKey = `${unit.unitId}#${rt.playedCount}`;
          if (rt.lastTriggeredUnitKey === triggerKey) {
            return true;
          }
          rt.lastTriggeredUnitKey = triggerKey;
          if (rt.unitId !== unit.unitId) {
            rt.unitId = unit.unitId;
            rt.playedCount = 0;
          }
          rt.playedCount += 1;
          const shouldReplay = rt.playedCount < shadowRepeatsRef.current;

          el.pause();
          setIsPlaying(false);

          const pauseMs = computeShadowPauseMs(
            unit,
            shadowPauseRef.current,
            playbackRateRef.current
          );
          const until = Date.now() + pauseMs;
          rt.pausedUntil = until;
          rt.nextAction = shouldReplay ? "replay" : "advance";
          rt.targetUnit = unit;
          setShadowCountdownMs(pauseMs);

          rt.timerId = window.setInterval(() => {
            const remaining = Math.max(0, until - Date.now());
            if (remaining <= 0) {
              executeShadowNext(false);
            } else {
              setShadowCountdownMs(remaining);
            }
          }, 100);
          return true;
        }
      }

      return false;
    },
    [activeSectionId, executeShadowNext]
  );

  // High-precision animation loop while playing for crisp sentence highlight + loop/shadow boundaries
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    const tick = () => {
      const el = audioRef.current;
      if (el && !el.paused) {
        const ms = Math.round(el.currentTime * 1000);
        if (!checkPlaybackBoundaries(el, ms)) {
          setCurrentTimeMs(ms);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, checkPlaybackBoundaries]);

  // Save reading/listening progress periodically
  useEffect(() => {
    if (!chapter || !activeSectionId || !activeBlock) return;
    const now = Date.now();
    if (now - lastSaveRef.current < 2000) return;
    lastSaveRef.current = now;
    saveProgress(
      {
        chapterId: chapter.chapter_id,
        sectionId: activeSectionId,
        blockId: activeBlock.block_id,
        timeMs: currentTimeMs,
        updatedAt: now,
      },
      bookId
    );
  }, [bookId, chapter, activeSectionId, activeBlock, currentTimeMs]);

  const playUnit = useCallback(
    (unit: SentencePlaybackUnit, fromUserGesture = true) => {
      cancelShadowTimer(true);
      shadowRef.current.unitId = unit.unitId;
      if (practiceModeRef.current === "sentence_loop") {
        setLoopUnitId(unit.unitId);
      } else if (practiceModeRef.current === "block_loop") {
        setLoopBlockId(unit.blockId);
      }
      loadAndSeek(unit.sectionId, unit.startMs, true, fromUserGesture);
    },
    [cancelShadowTimer, loadAndSeek]
  );

  const playBlock = useCallback(
    (block: ContentBlock, sentenceIdx?: number) => {
      if (!block.audio) return;
      cancelShadowTimer(true);
      const targetUnit =
        sentenceIdx !== undefined
          ? sentenceTimeline.find(
              (u) => u.blockId === block.block_id && u.sentenceIndices.includes(sentenceIdx)
            )
          : sentenceTimeline.find((u) => u.blockId === block.block_id);

      if (targetUnit) {
        shadowRef.current.unitId = targetUnit.unitId;
        if (practiceModeRef.current === "sentence_loop") {
          setLoopUnitId(targetUnit.unitId);
        }
      }
      if (practiceModeRef.current === "block_loop") {
        setLoopBlockId(block.block_id);
      }

      const targetMs =
        sentenceIdx !== undefined && block.audio.sentences[sentenceIdx]
          ? block.audio.sentences[sentenceIdx].start_ms
          : block.audio.start_ms;
      loadAndSeek(block.audio.section_id, targetMs, true, true);
    },
    [cancelShadowTimer, loadAndSeek, sentenceTimeline]
  );

  const togglePlayPause = useCallback(() => {
    // If paused in a shadowing countdown, tapping Play/Pause cancels the pause and stays paused
    if (shadowRef.current.pausedUntil !== null) {
      cancelShadowTimer(true);
      setIsPlaying(false);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    setAudioError(null);
    if (el.paused) {
      shadowRef.current.lastTriggeredUnitKey = null;
      void attemptPlay(el, true);
    } else {
      el.pause();
    }
  }, [attemptPlay, cancelShadowTimer]);

  const resumeAfterAutoplayBlock = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    setNeedsUserTapResume(false);
    setAudioError(null);
    shadowRef.current.lastTriggeredUnitKey = null;
    void attemptPlay(el, true);
  }, [attemptPlay]);

  const seekMs = useCallback(
    (ms: number) => {
      cancelShadowTimer(true);
      const el = audioRef.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(ms, durationMs || ms));
      el.currentTime = clamped / 1000;
      setCurrentTimeMs(clamped);
    },
    [cancelShadowTimer, durationMs]
  );

  const stepBlock = useCallback(
    (delta: -1 | 1) => {
      if (playableBlocks.length === 0) return;
      const idx = activeBlock
        ? playableBlocks.findIndex((b) => b.block_id === activeBlock.block_id)
        : 0;
      const nextIdx = Math.max(0, Math.min(playableBlocks.length - 1, idx + delta));
      playBlock(playableBlocks[nextIdx]);
    },
    [playableBlocks, activeBlock, playBlock]
  );

  const stepSentence = useCallback(
    (delta: -1 | 1) => {
      if (sentenceTimeline.length === 0) return;
      const currentIdx = activeUnit
        ? sentenceTimeline.findIndex((u) => u.unitId === activeUnit.unitId)
        : 0;
      const nextIdx = Math.max(
        0,
        Math.min(sentenceTimeline.length - 1, (currentIdx >= 0 ? currentIdx : 0) + delta)
      );
      playUnit(sentenceTimeline[nextIdx], true);
    },
    [sentenceTimeline, activeUnit, playUnit]
  );

  const replayCurrentSentence = useCallback(() => {
    if (activeUnit) {
      playUnit(activeUnit, true);
    } else if (activeBlock) {
      playBlock(activeBlock);
    }
  }, [activeUnit, activeBlock, playUnit, playBlock]);

  const skipShadowPause = useCallback(() => {
    executeShadowNext(true);
  }, [executeShadowNext]);

  const selectSection = useCallback(
    (sectionId: string, autoPlay = true) => {
      cancelShadowTimer(true);
      setLoopBlockId(null);
      setLoopUnitId(null);
      loadAndSeek(sectionId, 0, autoPlay, true);
    },
    [cancelShadowTimer, loadAndSeek]
  );

  const setSpeed = useCallback(
    (rate: number) => {
      onPlaybackRateChange(clampPlaybackRate(rate));
    },
    [onPlaybackRateChange]
  );

  // Attach native <audio> listeners + Media Session API for iOS/Android lock screen controls
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onLoadedMetadata = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDurationMs(Math.round(el.duration * 1000));
      }
      applyRate(el, playbackRateRef.current);
      const pending = pendingSeekRef.current;
      if (pending) {
        pendingSeekRef.current = null;
        if (pending.ms > 0) {
          el.currentTime = pending.ms / 1000;
        }
        if (pending.autoPlay) {
          void attemptPlay(el, false);
        }
      }
    };

    const onPlay = () => {
      setIsPlaying(true);
      setIsBuffering(false);
      setNeedsUserTapResume(false);
    };
    const onPause = () => {
      setIsPlaying(false);
    };
    const onWaiting = () => setIsBuffering(true);
    const onCanPlay = () => setIsBuffering(false);

    const onTimeUpdate = () => {
      const ms = Math.round(el.currentTime * 1000);
      // Fallback boundary check when tab/screen throttles RAF
      if (!el.paused && checkPlaybackBoundaries(el, ms)) {
        return;
      }
      setCurrentTimeMs(ms);
    };

    const onEnded = () => {
      const mode = practiceModeRef.current;
      if (mode === "sentence_loop") {
        const loopUnit = loopUnitRef.current || activeUnitRef.current;
        if (loopUnit && loopUnit.sectionId === activeSectionId) {
          el.currentTime = loopUnit.startMs / 1000;
          void attemptPlay(el, false);
          return;
        }
      }
      if (mode === "block_loop") {
        const loopTarget = loopBlockRef.current;
        if (loopTarget?.audio && loopTarget.audio.section_id === activeSectionId) {
          el.currentTime = loopTarget.audio.start_ms / 1000;
          void attemptPlay(el, false);
          return;
        }
      }
      if (mode === "shadow") {
        if (checkPlaybackBoundaries(el, Math.round(el.currentTime * 1000) + 100)) {
          return;
        }
      }
      // Auto-advance to next section for seamless lock-screen continuous listening
      const secIdx = audioSections.findIndex((s) => s.section_id === activeSectionId);
      if (secIdx >= 0 && secIdx < audioSections.length - 1) {
        loadAndSeek(audioSections[secIdx + 1].section_id, 0, true, false);
      } else {
        setIsPlaying(false);
      }
    };

    const onError = () => {
      setIsBuffering(false);
      setIsPlaying(false);
      setAudioError("音频加载失败，请检查网络连接或重试");
    };

    el.addEventListener("loadedmetadata", onLoadedMetadata);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("waiting", onWaiting);
    el.addEventListener("canplay", onCanPlay);
    el.addEventListener("timeupdate", onTimeUpdate);
    el.addEventListener("ended", onEnded);
    el.addEventListener("error", onError);

    return () => {
      el.removeEventListener("loadedmetadata", onLoadedMetadata);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("waiting", onWaiting);
      el.removeEventListener("canplay", onCanPlay);
      el.removeEventListener("timeupdate", onTimeUpdate);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("error", onError);
    };
  }, [activeSectionId, audioSections, applyRate, attemptPlay, checkPlaybackBoundaries, loadAndSeek]);

  // Update Media Session metadata & hardware/lock-screen controls (iOS + Android)
  useEffect(() => {
    if (!("mediaSession" in navigator) || !chapter || !activeSection) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${activeSection.title_en} · ${activeSection.title_zh}`,
        artist: `Ch.${chapter.order} ${chapter.title_en}`,
        album: "T-Echo · FMO Tractors",
        artwork: chapter.cover_image
          ? [{ src: contentUrl(chapter.cover_image), sizes: "512x512", type: "image/webp" }]
          : [],
      });
      navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";

      navigator.mediaSession.setActionHandler("play", () => {
        cancelShadowTimer(true);
        if (audioRef.current) void attemptPlay(audioRef.current, false);
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        cancelShadowTimer(true);
        audioRef.current?.pause();
      });
      navigator.mediaSession.setActionHandler("previoustrack", () =>
        sentenceStepDefault ? stepSentence(-1) : stepBlock(-1)
      );
      navigator.mediaSession.setActionHandler("nexttrack", () =>
        sentenceStepDefault ? stepSentence(1) : stepBlock(1)
      );
      navigator.mediaSession.setActionHandler("seekbackward", (d) => {
        cancelShadowTimer(true);
        const el = audioRef.current;
        if (el) el.currentTime = Math.max(0, el.currentTime - (d.seekOffset || 5));
      });
      navigator.mediaSession.setActionHandler("seekforward", (d) => {
        cancelShadowTimer(true);
        const el = audioRef.current;
        if (el) el.currentTime = Math.min(el.duration || 0, el.currentTime + (d.seekOffset || 5));
      });
      navigator.mediaSession.setActionHandler("seekto", (d) => {
        cancelShadowTimer(true);
        const el = audioRef.current;
        if (el && typeof d.seekTime === "number") {
          el.currentTime = d.seekTime;
          setCurrentTimeMs(Math.round(d.seekTime * 1000));
        }
      });
    } catch {
      // ignore unsupported MediaSession properties
    }
  }, [
    chapter,
    activeSection,
    isPlaying,
    sentenceStepDefault,
    stepBlock,
    stepSentence,
    attemptPlay,
    cancelShadowTimer,
  ]);

  return {
    audioRef,
    activeSectionId,
    activeSection,
    activeBlock,
    activeSentenceIdx,
    activeUnit,
    isPlaying,
    isBuffering,
    currentTimeMs,
    durationMs,
    loopBlockId,
    loopUnitId,
    shadowCountdownMs,
    needsUserTapResume,
    audioError,
    playBlock,
    playUnit,
    togglePlayPause,
    resumeAfterAutoplayBlock,
    seekMs,
    stepBlock,
    stepSentence,
    replayCurrentSentence,
    skipShadowPause,
    selectSection,
    setSpeed,
    cancelShadowTimer,
  };
}
