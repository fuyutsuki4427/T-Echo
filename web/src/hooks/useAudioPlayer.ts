import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AudioSectionMeta, ChapterData, ContentBlock } from "../types";
import { contentUrl, loadProgress, saveProgress } from "../lib/storage";

export const SPEED_OPTIONS = [0.75, 0.9, 1.0, 1.25, 1.5, 2.0] as const;

interface UseAudioPlayerOptions {
  chapter: ChapterData | null;
  audioSections: AudioSectionMeta[];
  playbackRate: number;
  onPlaybackRateChange: (rate: number) => void;
}

export function useAudioPlayer({
  chapter,
  audioSections,
  playbackRate,
  onPlaybackRateChange,
}: UseAudioPlayerOptions) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string>("");
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [loopBlockId, setLoopBlockId] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);

  const pendingSeekRef = useRef<{ secId: string; ms: number; autoPlay: boolean } | null>(null);
  const loopBlockRef = useRef<ContentBlock | null>(null);
  const lastSaveRef = useRef<number>(0);

  // Playable blocks ordered
  const playableBlocks = useMemo(
    () => (chapter ? chapter.blocks.filter((b) => Boolean(b.audio)) : []),
    [chapter]
  );

  const sectionMap = useMemo(() => {
    const m = new Map<string, AudioSectionMeta>();
    for (const s of audioSections) m.set(s.section_id, s);
    return m;
  }, [audioSections]);

  const activeSection = activeSectionId ? sectionMap.get(activeSectionId) ?? null : null;

  // Locate active block and sentence for current section & timestamp
  const { activeBlock, activeSentenceIdx } = useMemo(() => {
    if (!chapter || !activeSectionId) {
      return { activeBlock: null as ContentBlock | null, activeSentenceIdx: -1 };
    }
    const secBlocks = playableBlocks.filter((b) => b.audio?.section_id === activeSectionId);
    if (secBlocks.length === 0) {
      return { activeBlock: null as ContentBlock | null, activeSentenceIdx: -1 };
    }

    let found: ContentBlock | null = null;
    for (const b of secBlocks) {
      const a = b.audio!;
      if (currentTimeMs >= a.start_ms - 80 && currentTimeMs <= a.end_ms + 120) {
        found = b;
        break;
      }
    }
    // If inside inter-block gap, keep previous block softly active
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
    return { activeBlock: found, activeSentenceIdx: sIdx };
  }, [chapter, activeSectionId, playableBlocks, currentTimeMs]);

  useEffect(() => {
    if (!loopBlockId || !chapter) {
      loopBlockRef.current = null;
      return;
    }
    loopBlockRef.current = chapter.blocks.find((b) => b.block_id === loopBlockId) ?? null;
  }, [loopBlockId, chapter]);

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

  // Initialize chapter & restore last saved progress
  useEffect(() => {
    if (!chapter || audioSections.length === 0) return;
    const saved = loadProgress(chapter.chapter_id);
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
      el.src = contentUrl(targetSec.audio_url);
      el.load();
    }
  }, [chapter, audioSections, sectionMap]);

  // High-precision animation loop while playing for crisp sentence highlight + single-paragraph loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    const tick = () => {
      const el = audioRef.current;
      if (el && !el.paused) {
        const ms = Math.round(el.currentTime * 1000);
        const loopTarget = loopBlockRef.current;
        if (
          loopTarget?.audio &&
          loopTarget.audio.section_id === activeSectionId &&
          ms >= loopTarget.audio.end_ms - 35
        ) {
          el.currentTime = loopTarget.audio.start_ms / 1000;
          setCurrentTimeMs(loopTarget.audio.start_ms);
        } else {
          setCurrentTimeMs(ms);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, activeSectionId]);

  // Save reading/listening progress periodically
  useEffect(() => {
    if (!chapter || !activeSectionId || !activeBlock) return;
    const now = Date.now();
    if (now - lastSaveRef.current < 2000) return;
    lastSaveRef.current = now;
    saveProgress({
      chapterId: chapter.chapter_id,
      sectionId: activeSectionId,
      blockId: activeBlock.block_id,
      timeMs: currentTimeMs,
      updatedAt: now,
    });
  }, [chapter, activeSectionId, activeBlock, currentTimeMs]);

  const loadAndSeek = useCallback(
    (sectionId: string, ms: number, autoPlay: boolean) => {
      const el = audioRef.current;
      const sec = sectionMap.get(sectionId);
      if (!el || !sec) return;
      setAudioError(null);

      const targetSrc = contentUrl(sec.audio_url);
      const isSameSrc = el.currentSrc.endsWith(targetSrc) && el.readyState >= 1;

      if (isSameSrc) {
        el.currentTime = Math.max(0, ms / 1000);
        setCurrentTimeMs(ms);
        applyRate(el, playbackRate);
        if (autoPlay) {
          el.play().catch((err) => {
            setIsPlaying(false);
            setAudioError(err?.message || "浏览器阻止了自动播放，请再次点击播放");
          });
        }
        return;
      }

      // Switch section audio source (preserve user gesture by calling load + play when possible)
      setActiveSectionId(sectionId);
      setDurationMs(sec.duration_ms);
      setCurrentTimeMs(ms);
      setIsBuffering(autoPlay);
      pendingSeekRef.current = { secId: sectionId, ms, autoPlay };
      el.src = targetSrc;
      el.load();
      applyRate(el, playbackRate);
      if (autoPlay) {
        // Calling play() synchronously inside user gesture unlocks iOS Safari even before loadedmetadata
        el.play().catch(() => {
          // Will retry in onLoadedMetadata / onCanPlay
        });
      }
    },
    [sectionMap, playbackRate, applyRate]
  );

  const playBlock = useCallback(
    (block: ContentBlock, sentenceIdx?: number) => {
      if (!block.audio) return;
      const targetMs =
        sentenceIdx !== undefined && block.audio.sentences[sentenceIdx]
          ? block.audio.sentences[sentenceIdx].start_ms
          : block.audio.start_ms;
      // If looping another block, update loop target to the newly clicked block
      if (loopBlockId && loopBlockId !== block.block_id) {
        setLoopBlockId(block.block_id);
      }
      loadAndSeek(block.audio.section_id, targetMs, true);
    },
    [loadAndSeek, loopBlockId]
  );

  const togglePlayPause = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    setAudioError(null);
    if (el.paused) {
      applyRate(el, playbackRate);
      el.play().catch((err) => {
        setIsPlaying(false);
        setAudioError(err?.message || "无法启动音频播放");
      });
    } else {
      el.pause();
    }
  }, [playbackRate, applyRate]);

  const seekMs = useCallback((ms: number) => {
    const el = audioRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(ms, durationMs || ms));
    el.currentTime = clamped / 1000;
    setCurrentTimeMs(clamped);
  }, [durationMs]);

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

  const selectSection = useCallback(
    (sectionId: string, autoPlay = true) => {
      setLoopBlockId(null);
      loadAndSeek(sectionId, 0, autoPlay);
    },
    [loadAndSeek]
  );

  const toggleLoopActiveBlock = useCallback(() => {
    if (loopBlockId) {
      setLoopBlockId(null);
    } else if (activeBlock) {
      setLoopBlockId(activeBlock.block_id);
    }
  }, [loopBlockId, activeBlock]);

  const cycleSpeed = useCallback(() => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    onPlaybackRateChange(next);
  }, [playbackRate, onPlaybackRateChange]);

  // Attach native <audio> listeners + Media Session API for iOS/Android lock screen controls
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onLoadedMetadata = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDurationMs(Math.round(el.duration * 1000));
      }
      applyRate(el, playbackRate);
      const pending = pendingSeekRef.current;
      if (pending) {
        pendingSeekRef.current = null;
        if (pending.ms > 0) {
          el.currentTime = pending.ms / 1000;
        }
        if (pending.autoPlay) {
          el.play().catch(() => {});
        }
      }
    };

    const onPlay = () => {
      setIsPlaying(true);
      setIsBuffering(false);
    };
    const onPause = () => {
      setIsPlaying(false);
    };
    const onWaiting = () => setIsBuffering(true);
    const onCanPlay = () => setIsBuffering(false);

    const onTimeUpdate = () => {
      const ms = Math.round(el.currentTime * 1000);
      // Fallback loop check when tab/screen throttles RAF
      const loopTarget = loopBlockRef.current;
      if (
        !el.paused &&
        loopTarget?.audio &&
        loopTarget.audio.section_id === activeSectionId &&
        ms >= loopTarget.audio.end_ms - 35
      ) {
        el.currentTime = loopTarget.audio.start_ms / 1000;
        setCurrentTimeMs(loopTarget.audio.start_ms);
        return;
      }
      setCurrentTimeMs(ms);
    };

    const onEnded = () => {
      const loopTarget = loopBlockRef.current;
      if (loopTarget?.audio && loopTarget.audio.section_id === activeSectionId) {
        el.currentTime = loopTarget.audio.start_ms / 1000;
        el.play().catch(() => {});
        return;
      }
      // Auto-advance to next section for seamless lock-screen continuous listening
      const secIdx = audioSections.findIndex((s) => s.section_id === activeSectionId);
      if (secIdx >= 0 && secIdx < audioSections.length - 1) {
        loadAndSeek(audioSections[secIdx + 1].section_id, 0, true);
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
  }, [activeSectionId, audioSections, playbackRate, applyRate, loadAndSeek]);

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

      navigator.mediaSession.setActionHandler("play", () => audioRef.current?.play().catch(() => {}));
      navigator.mediaSession.setActionHandler("pause", () => audioRef.current?.pause());
      navigator.mediaSession.setActionHandler("previoustrack", () => stepBlock(-1));
      navigator.mediaSession.setActionHandler("nexttrack", () => stepBlock(1));
      navigator.mediaSession.setActionHandler("seekbackward", (d) => {
        const el = audioRef.current;
        if (el) el.currentTime = Math.max(0, el.currentTime - (d.seekOffset || 5));
      });
      navigator.mediaSession.setActionHandler("seekforward", (d) => {
        const el = audioRef.current;
        if (el) el.currentTime = Math.min(el.duration || 0, el.currentTime + (d.seekOffset || 5));
      });
      navigator.mediaSession.setActionHandler("seekto", (d) => {
        const el = audioRef.current;
        if (el && typeof d.seekTime === "number") {
          el.currentTime = d.seekTime;
          setCurrentTimeMs(Math.round(d.seekTime * 1000));
        }
      });
    } catch {
      // ignore unsupported MediaSession properties
    }
  }, [chapter, activeSection, isPlaying, stepBlock]);

  return {
    audioRef,
    activeSectionId,
    activeSection,
    activeBlock,
    activeSentenceIdx,
    isPlaying,
    isBuffering,
    currentTimeMs,
    durationMs,
    loopBlockId,
    audioError,
    playBlock,
    togglePlayPause,
    seekMs,
    stepBlock,
    selectSection,
    toggleLoopActiveBlock,
    cycleSpeed,
  };
}
