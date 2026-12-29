import { useCallback, useEffect, useRef, useState } from "react";
import type { TermEntry, VocabAudioTiming, VocabEntry } from "../types";
import { contentUrl } from "../lib/storage";

interface UseTermPronouncerOptions {
  termsAudioUrl?: string;
  vocabAudioUrl?: string;
  onBeforeSpeak?: () => void;
}

type SpriteChannel = "terms" | "vocab";

interface PendingSegment {
  id: string;
  en: string;
  startMs: number;
  endMs: number;
}

function cleanSpeechText(en: string): string {
  return en
    .replace(/\s*\(([^)]+)\)/g, ", $1")
    .replace(/\bPTO\b/g, "P T O")
    .replace(/\bLP-Gas\b/gi, "L P gas")
    .trim();
}

export function useTermPronouncer({
  termsAudioUrl,
  vocabAudioUrl,
  onBeforeSpeak,
}: UseTermPronouncerOptions) {
  const [termAudioEl, setTermAudioEl] = useState<HTMLAudioElement | null>(null);
  const [vocabAudioEl, setVocabAudioEl] = useState<HTMLAudioElement | null>(null);
  const termAudioElRef = useRef<HTMLAudioElement | null>(null);
  const vocabAudioElRef = useRef<HTMLAudioElement | null>(null);
  const [speakingTermId, setSpeakingTermId] = useState<string | null>(null);

  const termAudioRef = useCallback((el: HTMLAudioElement | null) => {
    termAudioElRef.current = el;
    setTermAudioEl(el);
  }, []);

  const vocabAudioRef = useCallback((el: HTMLAudioElement | null) => {
    vocabAudioElRef.current = el;
    setVocabAudioEl(el);
  }, []);

  const activeRef = useRef<{
    channel: SpriteChannel;
    id: string;
    endMs: number;
  } | null>(null);

  const pendingRef = useRef<Record<SpriteChannel, PendingSegment | null>>({
    terms: null,
    vocab: null,
  });

  const rafRef = useRef<number>(0);

  const cancelRaf = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const getAudioEl = useCallback((channel: SpriteChannel) => {
    return channel === "terms" ? termAudioElRef.current : vocabAudioElRef.current;
  }, []);

  const pauseChannel = useCallback(
    (channel: SpriteChannel) => {
      const el = getAudioEl(channel);
      if (el && !el.paused) {
        el.pause();
      }
      pendingRef.current[channel] = null;
    },
    [getAudioEl]
  );

  const stopSpeaking = useCallback(() => {
    cancelRaf();
    activeRef.current = null;
    pauseChannel("terms");
    pauseChannel("vocab");
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeakingTermId(null);
  }, [cancelRaf, pauseChannel]);

  const speakWithSpeechSynthesis = useCallback((id: string, en: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSpeakingTermId(null);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleanSpeechText(en));
      utter.lang = "en-US";
      utter.rate = 0.92;
      utter.onend = () => setSpeakingTermId((cur) => (cur === id ? null : cur));
      utter.onerror = () => setSpeakingTermId((cur) => (cur === id ? null : cur));
      setSpeakingTermId(id);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeakingTermId(null);
    }
  }, []);

  const startBoundaryWatcher = useCallback(
    (channel: SpriteChannel, id: string, endMs: number) => {
      cancelRaf();
      activeRef.current = { channel, id, endMs };
      const tick = () => {
        const cur = activeRef.current;
        if (!cur || cur.channel !== channel || cur.id !== id) return;
        const el = getAudioEl(channel);
        if (!el || el.paused) {
          activeRef.current = null;
          setSpeakingTermId((prev) => (prev === id ? null : prev));
          return;
        }
        if (el.currentTime * 1000 >= cur.endMs) {
          el.pause();
          activeRef.current = null;
          setSpeakingTermId((prev) => (prev === id ? null : prev));
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [cancelRaf, getAudioEl]
  );

  // Wire listeners whenever either audio element mounts/changes (handles deferred mount after loading screen)
  useEffect(() => {
    const cleanups: Array<() => void> = [];

    const bind = (channel: SpriteChannel, el: HTMLAudioElement | null) => {
      if (!el) return;

      const handleLoadedMetadata = () => {
        const pending = pendingRef.current[channel];
        if (!pending) return;
        pendingRef.current[channel] = null;
        el.currentTime = Math.max(0, (pending.startMs - 15) / 1000);
        el.play()
          .then(() => {
            startBoundaryWatcher(channel, pending.id, pending.endMs + 35);
          })
          .catch(() => {
            setSpeakingTermId((prev) => (prev === pending.id ? null : prev));
          });
      };

      const handleTimeUpdate = () => {
        const cur = activeRef.current;
        if (cur && cur.channel === channel && !el.paused && el.currentTime * 1000 >= cur.endMs) {
          el.pause();
          activeRef.current = null;
          cancelRaf();
          setSpeakingTermId((prev) => (prev === cur.id ? null : prev));
        }
      };

      const handleEndedOrError = () => {
        const pending = pendingRef.current[channel];
        if (pending) {
          pendingRef.current[channel] = null;
          setSpeakingTermId((prev) => (prev === pending.id ? null : prev));
        }
        const cur = activeRef.current;
        if (cur && cur.channel === channel) {
          activeRef.current = null;
          cancelRaf();
          setSpeakingTermId((prev) => (prev === cur.id ? null : prev));
        }
      };

      el.addEventListener("loadedmetadata", handleLoadedMetadata);
      el.addEventListener("timeupdate", handleTimeUpdate);
      el.addEventListener("ended", handleEndedOrError);
      el.addEventListener("error", handleEndedOrError);

      cleanups.push(() => {
        el.removeEventListener("loadedmetadata", handleLoadedMetadata);
        el.removeEventListener("timeupdate", handleTimeUpdate);
        el.removeEventListener("ended", handleEndedOrError);
        el.removeEventListener("error", handleEndedOrError);
      });
    };

    bind("terms", termAudioEl);
    bind("vocab", vocabAudioEl);

    return () => {
      for (const fn of cleanups) fn();
    };
  }, [termAudioEl, vocabAudioEl, cancelRaf, startBoundaryWatcher]);

  // Preload sprite metadata once both the <audio> element AND URL are ready
  useEffect(() => {
    if (!termAudioEl || !termsAudioUrl) return;
    const src = contentUrl(termsAudioUrl);
    if (!termAudioEl.currentSrc.endsWith(src)) {
      termAudioEl.src = src;
      termAudioEl.preload = "metadata";
      termAudioEl.load();
    }
  }, [termAudioEl, termsAudioUrl]);

  useEffect(() => {
    if (!vocabAudioEl || !vocabAudioUrl) return;
    const src = contentUrl(vocabAudioUrl);
    if (!vocabAudioEl.currentSrc.endsWith(src)) {
      vocabAudioEl.src = src;
      vocabAudioEl.preload = "metadata";
      vocabAudioEl.load();
    }
  }, [vocabAudioEl, vocabAudioUrl]);

  useEffect(() => () => cancelRaf(), [cancelRaf]);

  const speakFromSprite = useCallback(
    (
      channel: SpriteChannel,
      spriteUrl: string | undefined,
      id: string,
      en: string,
      audio?: VocabAudioTiming
    ) => {
      onBeforeSpeak?.();
      cancelRaf();
      activeRef.current = null;
      pauseChannel(channel === "terms" ? "vocab" : "terms");
      pendingRef.current[channel] = null;

      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }

      const el = getAudioEl(channel);
      if (el && spriteUrl && audio) {
        const src = contentUrl(spriteUrl);
        const startSec = Math.max(0, (audio.start_ms - 15) / 1000);
        const endMs = audio.end_ms + 35;

        setSpeakingTermId(id);

        if (el.currentSrc.endsWith(src) && el.readyState >= 1) {
          el.currentTime = startSec;
          el.play()
            .then(() => {
              startBoundaryWatcher(channel, id, endMs);
            })
            .catch(() => {
              setSpeakingTermId((prev) => (prev === id ? null : prev));
            });
          return;
        }

        // Metadata not yet loaded: wait for loadedmetadata to seek accurately before playing
        // so playback never starts from 0:00 without a boundary watcher.
        pendingRef.current[channel] = {
          id,
          en,
          startMs: audio.start_ms,
          endMs: audio.end_ms,
        };
        if (!el.currentSrc.endsWith(src)) {
          el.src = src;
        }
        el.preload = "metadata";
        el.load();
        return;
      }

      speakWithSpeechSynthesis(id, en);
    },
    [
      onBeforeSpeak,
      cancelRaf,
      pauseChannel,
      getAudioEl,
      startBoundaryWatcher,
      speakWithSpeechSynthesis,
    ]
  );

  const speakTerm = useCallback(
    (term: TermEntry) => {
      speakFromSprite("terms", termsAudioUrl, term.id, term.en, term.audio);
    },
    [speakFromSprite, termsAudioUrl]
  );

  const speakVocab = useCallback(
    (entry: VocabEntry) => {
      speakFromSprite("vocab", vocabAudioUrl, entry.id, entry.en, entry.audio);
    },
    [speakFromSprite, vocabAudioUrl]
  );

  return {
    termAudioRef,
    vocabAudioRef,
    speakingTermId,
    speakTerm,
    speakVocab,
    stopSpeaking,
  };
}
