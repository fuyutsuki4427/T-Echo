import { useCallback, useEffect, useRef, useState } from "react";
import type { TermEntry } from "../types";
import { contentUrl } from "../lib/storage";

interface UseTermPronouncerOptions {
  termsAudioUrl?: string;
  onBeforeSpeak?: () => void;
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
  onBeforeSpeak,
}: UseTermPronouncerOptions) {
  const termAudioRef = useRef<HTMLAudioElement | null>(null);
  const [speakingTermId, setSpeakingTermId] = useState<string | null>(null);
  const activeEndMsRef = useRef<number | null>(null);
  const pendingSegmentRef = useRef<{
    termId: string;
    startMs: number;
    endMs: number;
  } | null>(null);
  const rafRef = useRef<number>(0);

  const cancelRaf = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    cancelRaf();
    activeEndMsRef.current = null;
    pendingSegmentRef.current = null;
    const el = termAudioRef.current;
    if (el && !el.paused) {
      el.pause();
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeakingTermId(null);
  }, [cancelRaf]);

  const speakWithSpeechSynthesis = useCallback((term: TermEntry) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSpeakingTermId(null);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleanSpeechText(term.en));
      utter.lang = "en-US";
      utter.rate = 0.92;
      utter.onend = () => setSpeakingTermId((cur) => (cur === term.id ? null : cur));
      utter.onerror = () => setSpeakingTermId((cur) => (cur === term.id ? null : cur));
      setSpeakingTermId(term.id);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeakingTermId(null);
    }
  }, []);

  const startBoundaryWatcher = useCallback(
    (termId: string, endMs: number) => {
      cancelRaf();
      activeEndMsRef.current = endMs;
      const tick = () => {
        const el = termAudioRef.current;
        const limit = activeEndMsRef.current;
        if (!el || limit === null) return;
        if (el.paused) {
          setSpeakingTermId((cur) => (cur === termId ? null : cur));
          return;
        }
        if (el.currentTime * 1000 >= limit) {
          el.pause();
          activeEndMsRef.current = null;
          setSpeakingTermId((cur) => (cur === termId ? null : cur));
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [cancelRaf]
  );

  // Attach listeners to dedicated term sprite audio element
  useEffect(() => {
    const el = termAudioRef.current;
    if (!el) return;

    const handleLoadedMetadata = () => {
      const pending = pendingSegmentRef.current;
      if (!pending) return;
      pendingSegmentRef.current = null;
      el.currentTime = Math.max(0, (pending.startMs - 15) / 1000);
      el.play()
        .then(() => {
          startBoundaryWatcher(pending.termId, pending.endMs + 35);
        })
        .catch(() => {
          setSpeakingTermId(null);
        });
    };

    const handleTimeUpdate = () => {
      const limit = activeEndMsRef.current;
      if (limit !== null && !el.paused && el.currentTime * 1000 >= limit) {
        el.pause();
        activeEndMsRef.current = null;
        cancelRaf();
        setSpeakingTermId(null);
      }
    };

    const handleEnded = () => {
      activeEndMsRef.current = null;
      cancelRaf();
      setSpeakingTermId(null);
    };

    el.addEventListener("loadedmetadata", handleLoadedMetadata);
    el.addEventListener("timeupdate", handleTimeUpdate);
    el.addEventListener("ended", handleEnded);

    return () => {
      el.removeEventListener("loadedmetadata", handleLoadedMetadata);
      el.removeEventListener("timeupdate", handleTimeUpdate);
      el.removeEventListener("ended", handleEnded);
    };
  }, [cancelRaf, startBoundaryWatcher]);

  // Preload sprite metadata gently once termsAudioUrl is available
  useEffect(() => {
    const el = termAudioRef.current;
    if (!el || !termsAudioUrl) return;
    const src = contentUrl(termsAudioUrl);
    if (!el.currentSrc.endsWith(src)) {
      el.src = src;
      el.preload = "metadata";
      el.load();
    }
  }, [termsAudioUrl]);

  useEffect(() => () => cancelRaf(), [cancelRaf]);

  const speakTerm = useCallback(
    (term: TermEntry) => {
      onBeforeSpeak?.();
      cancelRaf();
      activeEndMsRef.current = null;
      pendingSegmentRef.current = null;

      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }

      const el = termAudioRef.current;
      if (el && termsAudioUrl && term.audio) {
        const src = contentUrl(termsAudioUrl);
        const startSec = Math.max(0, (term.audio.start_ms - 15) / 1000);
        const endMs = term.audio.end_ms + 35;

        setSpeakingTermId(term.id);

        if (el.currentSrc.endsWith(src) && el.readyState >= 1) {
          el.currentTime = startSec;
          el.play()
            .then(() => {
              startBoundaryWatcher(term.id, endMs);
            })
            .catch(() => {
              speakWithSpeechSynthesis(term);
            });
          return;
        }

        // Source not loaded yet: set src + unlock iOS Safari play inside user gesture
        pendingSegmentRef.current = {
          termId: term.id,
          startMs: term.audio.start_ms,
          endMs: term.audio.end_ms,
        };
        el.src = src;
        el.load();
        el.play().catch(() => {
          // Will start in loadedmetadata or fallback if error
        });
        return;
      }

      speakWithSpeechSynthesis(term);
    },
    [onBeforeSpeak, cancelRaf, termsAudioUrl, startBoundaryWatcher, speakWithSpeechSynthesis]
  );

  return {
    termAudioRef,
    speakingTermId,
    speakTerm,
    stopSpeaking,
  };
}
