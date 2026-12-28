import { useEffect, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
  CaretUp,
  CircleNotch,
  Crosshair,
  Minus,
  Pause,
  Play,
  Plus,
  RepeatOnce,
  SkipBack,
  SkipForward,
  X,
} from "@phosphor-icons/react";
import type { AudioSectionMeta } from "../types";
import {
  DEFAULT_PLAYBACK_RATE,
  formatPlaybackRate,
  MAX_PLAYBACK_RATE,
  MIN_PLAYBACK_RATE,
  PLAYBACK_RATE_STEP,
  SPEED_PRESETS,
  stepPlaybackRate,
} from "../lib/playbackRate";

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
  onChangeSpeed: (rate: number) => void;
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
  onChangeSpeed,
  onSelectSection,
  onReturnToActive,
}: AudioDockProps) {
  const [speedOpen, setSpeedOpen] = useState(false);
  const speedPanelRef = useRef<HTMLDivElement | null>(null);
  const speedTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!speedOpen) return;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (speedPanelRef.current?.contains(target)) return;
      if (speedTriggerRef.current?.contains(target)) return;
      setSpeedOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSpeedOpen(false);
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [speedOpen]);

  const progressPct = durationMs > 0 ? Math.min(100, (currentTimeMs / durationMs) * 100) : 0;
  const speedPct = Math.min(
    100,
    Math.max(
      0,
      ((playbackRate - MIN_PLAYBACK_RATE) / (MAX_PLAYBACK_RATE - MIN_PLAYBACK_RATE)) * 100
    )
  );
  const canDecrease = playbackRate > MIN_PLAYBACK_RATE + 0.001;
  const canIncrease = playbackRate < MAX_PLAYBACK_RATE - 0.001;
  const isCustomRate = Math.abs(playbackRate - DEFAULT_PLAYBACK_RATE) > 0.001;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30">
      {/* Floating "Back to active sentence" button */}
      {showReturnToActive && !speedOpen && (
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

      {/* Lightweight speed popover docked right above AudioDock */}
      {speedOpen && (
        <div className="mx-auto mb-2 flex max-w-3xl justify-end px-3 sm:px-5">
          <div
            ref={speedPanelRef}
            role="dialog"
            aria-label="语速调节"
            className="pointer-events-auto w-full max-w-[340px] rounded-2xl border p-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.14)] backdrop-blur-md"
            style={{
              backgroundColor: "color-mix(in srgb, var(--bg-surface) 97%, transparent)",
              borderColor: "var(--border-subtle)",
            }}
          >
            {/* Header row */}
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="text-xs font-semibold"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  语速调节
                </span>
                <span
                  className="tabular-nums rounded-md px-1.5 py-0.5 text-xs font-bold"
                  style={{
                    backgroundColor: isCustomRate ? "var(--accent-soft)" : "var(--bg-muted)",
                    color: isCustomRate ? "var(--accent-primary)" : "var(--ink-primary)",
                  }}
                >
                  {formatPlaybackRate(playbackRate)}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {isCustomRate && (
                  <button
                    type="button"
                    onClick={() => onChangeSpeed(DEFAULT_PLAYBACK_RATE)}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors"
                    style={{
                      backgroundColor: "var(--bg-muted)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    <ArrowCounterClockwise size={12} weight="bold" aria-hidden="true" />
                    原速
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSpeedOpen(false)}
                  aria-label="关闭语速面板"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <X size={15} weight="bold" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Direct-select preset pills (one tap, no cycling) */}
            <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="常用语速档位">
              {SPEED_PRESETS.map((preset) => {
                const active = Math.abs(playbackRate - preset) < 0.001;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangeSpeed(preset)}
                    aria-pressed={active}
                    className="tabular-nums flex h-10 cursor-pointer items-center justify-center rounded-xl text-xs font-bold transition-colors"
                    style={{
                      backgroundColor: active ? "var(--accent-primary)" : "var(--bg-muted)",
                      color: active ? "#ffffff" : "var(--ink-primary)",
                    }}
                  >
                    {formatPlaybackRate(preset)}
                  </button>
                );
              })}
            </div>

            {/* Fine-tune slider + +/-0.05 buttons (0.6x to 1.25x) */}
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                disabled={!canDecrease}
                onClick={() => onChangeSpeed(stepPlaybackRate(playbackRate, -1))}
                aria-label="减慢 0.05 倍速"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                style={{
                  backgroundColor: "var(--bg-muted)",
                  color: "var(--ink-primary)",
                }}
              >
                <Minus size={15} weight="bold" aria-hidden="true" />
              </button>

              <div className="flex min-w-0 flex-1 flex-col">
                <input
                  type="range"
                  aria-label="精细调节语速"
                  min={MIN_PLAYBACK_RATE}
                  max={MAX_PLAYBACK_RATE}
                  step={PLAYBACK_RATE_STEP}
                  value={playbackRate}
                  onChange={(e) => onChangeSpeed(Number(e.target.value))}
                  className="audio-range h-6 w-full"
                  style={{
                    backgroundImage: `linear-gradient(to right, var(--accent-primary) ${speedPct}%, var(--border-subtle) ${speedPct}%)`,
                    backgroundSize: "100% 5px",
                    backgroundRepeat: "no-repeat",
                    backgroundPosition: "center",
                  }}
                />
                <div
                  className="tabular-nums -mt-0.5 flex justify-between text-[10px]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <span>0.6x 慢听</span>
                  <span>1.0x 原速</span>
                  <span>1.25x</span>
                </div>
              </div>

              <button
                type="button"
                disabled={!canIncrease}
                onClick={() => onChangeSpeed(stepPlaybackRate(playbackRate, 1))}
                aria-label="加快 0.05 倍速"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                style={{
                  backgroundColor: "var(--bg-muted)",
                  color: "var(--ink-primary)",
                }}
              >
                <Plus size={15} weight="bold" aria-hidden="true" />
              </button>
            </div>
          </div>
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
                backgroundImage: `linear-gradient(to right, var(--accent-primary) ${progressPct}%, var(--border-subtle) ${progressPct}%)`,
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

            {/* Playback speed popover trigger */}
            <button
              ref={speedTriggerRef}
              type="button"
              onClick={() => setSpeedOpen((v) => !v)}
              aria-haspopup="dialog"
              aria-expanded={speedOpen}
              aria-label={`调节语速，当前 ${formatPlaybackRate(playbackRate)}`}
              className="tabular-nums flex h-11 min-w-[68px] cursor-pointer items-center justify-center gap-0.5 rounded-xl px-2 text-xs font-bold transition-colors"
              style={{
                backgroundColor:
                  speedOpen || isCustomRate ? "var(--accent-soft)" : "var(--bg-muted)",
                color:
                  speedOpen || isCustomRate ? "var(--accent-primary)" : "var(--ink-primary)",
              }}
            >
              <span>{formatPlaybackRate(playbackRate)}</span>
              <CaretUp
                size={12}
                weight="bold"
                aria-hidden="true"
                className="transition-transform duration-150"
                style={{ transform: speedOpen ? "rotate(180deg)" : "rotate(0deg)" }}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
