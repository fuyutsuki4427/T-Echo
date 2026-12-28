import {
  CircleNotch,
  Crosshair,
  Pause,
  Play,
  RepeatOnce,
  SkipBack,
  SkipForward,
} from "@phosphor-icons/react";
import type { AudioSectionMeta } from "../types";

interface AudioDockProps {
  activeSection: AudioSectionMeta | null;
  sections: AudioSectionMeta[];
  isPlaying: boolean;
  isBuffering: boolean;
  currentTimeMs: number;
  durationMs: number;
  playbackRate: number;
  isLooping: boolean;
  audioError: string | null;
  showReturnToActive: boolean;
  onTogglePlay: () => void;
  onSeekMs: (ms: number) => void;
  onStepBlock: (delta: -1 | 1) => void;
  onToggleLoop: () => void;
  onCycleSpeed: () => void;
  onSelectSection: (sectionId: string) => void;
  onReturnToActive: () => void;
}

function fmtTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function AudioDock({
  activeSection,
  sections,
  isPlaying,
  isBuffering,
  currentTimeMs,
  durationMs,
  playbackRate,
  isLooping,
  audioError,
  showReturnToActive,
  onTogglePlay,
  onSeekMs,
  onStepBlock,
  onToggleLoop,
  onCycleSpeed,
  onSelectSection,
  onReturnToActive,
}: AudioDockProps) {
  const progressPct = durationMs > 0 ? Math.min(100, (currentTimeMs / durationMs) * 100) : 0;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30">
      {/* Floating "Back to active sentence" button */}
      {showReturnToActive && (
        <div className="mx-auto mb-2 flex max-w-3xl justify-end px-4">
          <button
            type="button"
            onClick={onReturnToActive}
            className="pointer-events-auto inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-white shadow-lg"
            style={{ backgroundColor: "var(--accent-primary)" }}
          >
            <Crosshair size={15} weight="bold" aria-hidden="true" />
            回到当前句
          </button>
        </div>
      )}

      <div
        className="pointer-events-auto safe-bottom border-t shadow-[0_-4px_20px_rgba(0,0,0,0.06)] backdrop-blur-md"
        style={{
          backgroundColor: "color-mix(in srgb, var(--bg-surface) 95%, transparent)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="mx-auto max-w-3xl px-3.5 pb-2.5 pt-2 sm:px-5">
          {audioError && (
            <div
              className="mb-1.5 rounded-lg px-2.5 py-1 text-xs"
              style={{
                backgroundColor: "var(--accent-amber-bg)",
                color: "var(--accent-amber)",
              }}
            >
              {audioError}
            </div>
          )}

          {/* Section switcher + timestamps */}
          <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
            <select
              aria-label="切换本章节音频小节"
              value={activeSection?.section_id || ""}
              onChange={(e) => onSelectSection(e.target.value)}
              className="min-w-0 max-w-[65%] cursor-pointer truncate rounded-lg border px-2 py-1 text-xs font-medium"
              style={{
                backgroundColor: "var(--bg-muted)",
                borderColor: "var(--border-subtle)",
                color: "var(--ink-primary)",
              }}
            >
              {sections.map((s, idx) => (
                <option key={s.section_id} value={s.section_id}>
                  {idx + 1}. {s.title_zh} ({s.title_en})
                </option>
              ))}
            </select>

            <span
              className="tabular-nums shrink-0 font-medium"
              style={{ color: "var(--ink-muted)" }}
            >
              {fmtTime(currentTimeMs)} / {fmtTime(durationMs)}
            </span>
          </div>

          {/* Progress scrubber */}
          <div className="flex items-center">
            <input
              type="range"
              aria-label="音频进度条"
              min={0}
              max={Math.max(1, durationMs)}
              value={Math.min(currentTimeMs, Math.max(1, durationMs))}
              onChange={(e) => onSeekMs(Number(e.target.value))}
              className="audio-range h-6 w-full"
              style={{
                background: `linear-gradient(to right, var(--accent-primary) ${progressPct}%, var(--border-subtle) ${progressPct}%)`,
                backgroundSize: "100% 5px",
                backgroundRepeat: "no-repeat",
                backgroundPosition: "center",
              }}
            />
          </div>

          {/* Playback transport controls */}
          <div className="mt-1 flex items-center justify-between">
            {/* Loop single paragraph */}
            <button
              type="button"
              onClick={onToggleLoop}
              aria-label="单段循环复读"
              aria-pressed={isLooping}
              className="flex h-11 min-w-[64px] cursor-pointer items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition-colors"
              style={{
                backgroundColor: isLooping ? "var(--accent-amber-bg)" : "var(--bg-muted)",
                color: isLooping ? "var(--accent-amber)" : "var(--ink-secondary)",
              }}
            >
              <RepeatOnce size={18} weight={isLooping ? "bold" : "regular"} aria-hidden="true" />
              <span>循环</span>
            </button>

            {/* Prev / Play / Next */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onStepBlock(-1)}
                aria-label="上一段"
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl transition-colors"
                style={{
                  backgroundColor: "var(--bg-muted)",
                  color: "var(--ink-primary)",
                }}
              >
                <SkipBack size={20} weight="fill" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? "暂停播放" : "开始播放"}
                className="flex h-12 w-14 cursor-pointer items-center justify-center rounded-2xl text-white shadow-sm transition-colors"
                style={{ backgroundColor: "var(--accent-primary)" }}
              >
                {isBuffering ? (
                  <CircleNotch size={24} className="animate-spin" aria-hidden="true" />
                ) : isPlaying ? (
                  <Pause size={24} weight="fill" aria-hidden="true" />
                ) : (
                  <Play size={24} weight="fill" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onStepBlock(1)}
                aria-label="下一段"
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl transition-colors"
                style={{
                  backgroundColor: "var(--bg-muted)",
                  color: "var(--ink-primary)",
                }}
              >
                <SkipForward size={20} weight="fill" aria-hidden="true" />
              </button>
            </div>

            {/* Playback speed */}
            <button
              type="button"
              onClick={onCycleSpeed}
              aria-label={`切换语速，当前 ${playbackRate} 倍速`}
              className="tabular-nums flex h-11 min-w-[64px] cursor-pointer items-center justify-center rounded-xl px-2.5 text-xs font-bold transition-colors"
              style={{
                backgroundColor:
                  playbackRate !== 1.0 ? "var(--accent-soft)" : "var(--bg-muted)",
                color:
                  playbackRate !== 1.0 ? "var(--accent-primary)" : "var(--ink-primary)",
              }}
            >
              {playbackRate
                .toFixed(playbackRate % 1 === 0 ? 1 : 2)
                .replace(/(\.\d)0$/, "$1")}x
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
