import { useEffect, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
  CaretUp,
  CircleNotch,
  Crosshair,
  MicrophoneStage,
  Minus,
  Pause,
  Play,
  Plus,
  Repeat,
  RepeatOnce,
  SkipBack,
  SkipForward,
  SpeakerHigh,
  X,
} from "@phosphor-icons/react";
import type { AudioSectionMeta, PracticeMode, ShadowPauseMode } from "../types";
import {
  DEFAULT_PLAYBACK_RATE,
  formatPlaybackRate,
  MAX_PLAYBACK_RATE,
  MIN_PLAYBACK_RATE,
  PLAYBACK_RATE_STEP,
  SPEED_PRESETS,
  stepPlaybackRate,
} from "../lib/playbackRate";
import {
  clampShadowPauseSec,
  formatShadowPauseSec,
  formatShadowPauseSummary,
  MAX_SHADOW_PAUSE_SEC,
  MIN_SHADOW_PAUSE_SEC,
  SHADOW_PAUSE_STEP_SEC,
  stepShadowPauseSec,
} from "../lib/shadowPause";

interface AudioDockProps {
  activeSection: AudioSectionMeta | null;
  sections: AudioSectionMeta[];
  isPlaying: boolean;
  isBuffering: boolean;
  currentTimeMs: number;
  durationMs: number;
  playbackRate: number;
  practiceMode: PracticeMode;
  shadowPause: ShadowPauseMode;
  shadowPauseSec: number;
  sentenceControlsActive: boolean;
  shadowCountdownMs: number | null;
  needsUserTapResume: boolean;
  audioError: string | null;
  showReturnToActive: boolean;
  onTogglePlay: () => void;
  onResumeAfterBlock: () => void;
  onSeekMs: (ms: number) => void;
  onStepPrev: () => void;
  onStepNext: () => void;
  onReplaySentence: () => void;
  onChangePracticeMode: (mode: PracticeMode) => void;
  onChangeShadowPause: (mode: ShadowPauseMode) => void;
  onChangeShadowPauseSec: (sec: number) => void;
  onSkipShadowPause: () => void;
  onChangeSpeed: (rate: number) => void;
  onSelectSection: (sectionId: string) => void;
  onReturnToActive: () => void;
}

const PRACTICE_OPTIONS: {
  id: PracticeMode;
  shortLabel: string;
  title: string;
  desc: string;
}[] = [
  { id: "off", shortLabel: "复读", title: "顺序连续播放", desc: "按章节自然连播，适合泛听" },
  { id: "sentence_loop", shortLabel: "单句", title: "单句循环精听", desc: "锁定当前句反复重播" },
  { id: "block_loop", shortLabel: "单段", title: "单段循环精听", desc: "锁定当前整段反复重播" },
  { id: "shadow", shortLabel: "跟读", title: "停顿跟读模式", desc: "播完一句自动停顿，开口复述后续播" },
];

const DOCK_SHADOW_PAUSE_OPTIONS: { id: ShadowPauseMode; label: string }[] = [
  { id: "short", label: "1.5s" },
  { id: "match", label: "等长" },
  { id: "long", label: "4s" },
  { id: "custom", label: "自定义" },
];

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
  practiceMode,
  shadowPause,
  shadowPauseSec,
  sentenceControlsActive,
  shadowCountdownMs,
  needsUserTapResume,
  audioError,
  showReturnToActive,
  onTogglePlay,
  onResumeAfterBlock,
  onSeekMs,
  onStepPrev,
  onStepNext,
  onReplaySentence,
  onChangePracticeMode,
  onChangeShadowPause,
  onChangeShadowPauseSec,
  onSkipShadowPause,
  onChangeSpeed,
  onSelectSection,
  onReturnToActive,
}: AudioDockProps) {
  const [speedOpen, setSpeedOpen] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const speedPanelRef = useRef<HTMLDivElement | null>(null);
  const speedTriggerRef = useRef<HTMLButtonElement | null>(null);
  const practicePanelRef = useRef<HTMLDivElement | null>(null);
  const practiceTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!speedOpen && !practiceOpen) return;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        speedPanelRef.current?.contains(target) ||
        speedTriggerRef.current?.contains(target) ||
        practicePanelRef.current?.contains(target) ||
        practiceTriggerRef.current?.contains(target)
      ) {
        return;
      }
      setSpeedOpen(false);
      setPracticeOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSpeedOpen(false);
        setPracticeOpen(false);
      }
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [speedOpen, practiceOpen]);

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
  const normalizedPauseSec = clampShadowPauseSec(shadowPauseSec);
  const pausePct = Math.min(
    100,
    Math.max(
      0,
      ((normalizedPauseSec - MIN_SHADOW_PAUSE_SEC) /
        (MAX_SHADOW_PAUSE_SEC - MIN_SHADOW_PAUSE_SEC)) *
        100
    )
  );
  const canDecreasePause = normalizedPauseSec > MIN_SHADOW_PAUSE_SEC + 0.001;
  const canIncreasePause = normalizedPauseSec < MAX_SHADOW_PAUSE_SEC - 0.001;
  const currentPractice =
    PRACTICE_OPTIONS.find((x) => x.id === practiceMode) ?? PRACTICE_OPTIONS[0];
  const isPracticeActive = practiceMode !== "off";
  const inShadowPause = shadowCountdownMs !== null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30">
      {/* Floating "Back to active sentence" button */}
      {showReturnToActive && !speedOpen && !practiceOpen && (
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

      {/* Practice / Repeat / Shadowing popover docked above left button */}
      {practiceOpen && (
        <div className="mx-auto mb-2 flex max-w-3xl justify-start px-3 sm:px-5">
          <div
            ref={practicePanelRef}
            role="dialog"
            aria-label="精听与跟读模式"
            className="pointer-events-auto w-full max-w-[320px] overflow-y-auto rounded-2xl border p-3 shadow-[0_12px_32px_rgba(0,0,0,0.14)] backdrop-blur-md"
            style={{
              maxHeight: "calc(100vh - 180px)",
              backgroundColor: "var(--bg-popover)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold" style={{ color: "var(--ink-secondary)" }}>
                精听与跟读模式
              </span>
              <button
                type="button"
                onClick={() => setPracticeOpen(false)}
                aria-label="关闭复读模式面板"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                style={{ color: "var(--ink-muted)" }}
              >
                <X size={15} weight="bold" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-1.5" role="radiogroup" aria-label="精听与跟读模式选项">
              {PRACTICE_OPTIONS.map((opt) => {
                const active = practiceMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      onChangePracticeMode(opt.id);
                      setPracticeOpen(false);
                    }}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors"
                    style={{
                      backgroundColor: active ? "var(--bg-active)" : "var(--bg-canvas)",
                      borderColor: active ? "var(--accent-primary)" : "var(--border-subtle)",
                    }}
                  >
                    <div className="min-w-0">
                      <div
                        className="text-xs font-bold"
                        style={{
                          color: active ? "var(--accent-primary)" : "var(--ink-primary)",
                        }}
                      >
                        {opt.title}
                      </div>
                      <div className="mt-0.5 text-[11px]" style={{ color: "var(--ink-muted)" }}>
                        {opt.id === "shadow"
                          ? `播完一句停顿「${formatShadowPauseSummary(shadowPause, normalizedPauseSec)}」，复述后续播`
                          : opt.desc}
                      </div>
                    </div>
                    <span
                      className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: active ? "var(--accent-primary)" : "var(--bg-muted)",
                        color: active ? "#ffffff" : "var(--ink-secondary)",
                      }}
                    >
                      {opt.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>

            {practiceMode === "shadow" && (
              <div
                className="mt-2.5 border-t pt-2.5"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    跟读停顿时长
                  </span>
                  <span
                    className="tabular-nums text-[11px] font-bold"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    {formatShadowPauseSummary(shadowPause, normalizedPauseSec)}
                  </span>
                </div>

                <div
                  className="grid grid-cols-4 gap-1 rounded-xl p-1"
                  style={{ backgroundColor: "var(--bg-muted)" }}
                >
                  {DOCK_SHADOW_PAUSE_OPTIONS.map((pOpt) => {
                    const pActive = shadowPause === pOpt.id;
                    return (
                      <button
                        key={pOpt.id}
                        type="button"
                        onClick={() => onChangeShadowPause(pOpt.id)}
                        aria-pressed={pActive}
                        className="tabular-nums h-8 cursor-pointer rounded-lg text-[11px] font-semibold transition-colors"
                        style={{
                          backgroundColor: pActive ? "var(--bg-surface)" : "transparent",
                          color: pActive ? "var(--accent-primary)" : "var(--ink-secondary)",
                          boxShadow: pActive ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
                        }}
                      >
                        {pOpt.label}
                      </button>
                    );
                  })}
                </div>

                {shadowPause === "custom" && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canDecreasePause}
                      onClick={() =>
                        onChangeShadowPauseSec(stepShadowPauseSec(normalizedPauseSec, -1))
                      }
                      aria-label="减少 0.5 秒停顿"
                      className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                      style={{
                        backgroundColor: "var(--bg-muted)",
                        color: "var(--ink-primary)",
                      }}
                    >
                      <Minus size={14} weight="bold" aria-hidden="true" />
                    </button>

                    <div className="flex min-w-0 flex-1 flex-col">
                      <input
                        type="range"
                        aria-label="快捷调节自定义停顿秒数"
                        min={MIN_SHADOW_PAUSE_SEC}
                        max={MAX_SHADOW_PAUSE_SEC}
                        step={SHADOW_PAUSE_STEP_SEC}
                        value={normalizedPauseSec}
                        onChange={(e) =>
                          onChangeShadowPauseSec(clampShadowPauseSec(Number(e.target.value)))
                        }
                        className="audio-range h-6 w-full"
                        style={{
                          backgroundImage: `linear-gradient(to right, var(--accent-primary) ${pausePct}%, var(--border-subtle) ${pausePct}%)`,
                          backgroundSize: "100% 5px",
                          backgroundRepeat: "no-repeat",
                          backgroundPosition: "center",
                        }}
                      />
                      <div
                        className="tabular-nums -mt-0.5 flex justify-between text-[10px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        <span>0.5s</span>
                        <span>{formatShadowPauseSec(normalizedPauseSec)}</span>
                        <span>15s</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!canIncreasePause}
                      onClick={() =>
                        onChangeShadowPauseSec(stepShadowPauseSec(normalizedPauseSec, 1))
                      }
                      aria-label="增加 0.5 秒停顿"
                      className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                      style={{
                        backgroundColor: "var(--bg-muted)",
                        color: "var(--ink-primary)",
                      }}
                    >
                      <Plus size={14} weight="bold" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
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
              backgroundColor: "var(--bg-popover)",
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
          backgroundColor: "var(--bg-dock)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="mx-auto max-w-3xl px-3.5 pb-2.5 pt-2 sm:px-5">
          {/* Mobile autoplay-block recovery banner */}
          {needsUserTapResume && (
            <div
              role="status"
              className="mb-1.5 flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs"
              style={{
                backgroundColor: "var(--accent-amber-bg)",
                color: "var(--accent-amber)",
              }}
            >
              <span className="flex min-w-0 items-center gap-1.5 font-medium">
                <SpeakerHigh size={14} weight="fill" className="shrink-0" aria-hidden="true" />
                <span className="truncate">浏览器暂停了自动续播</span>
              </span>
              <button
                type="button"
                onClick={onResumeAfterBlock}
                className="shrink-0 cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold text-white"
                style={{ backgroundColor: "var(--accent-primary)" }}
              >
                轻点继续播放
              </button>
            </div>
          )}

          {/* Shadowing countdown bar */}
          {inShadowPause && (
            <div
              role="status"
              className="mb-1.5 flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent-primary)",
              }}
            >
              <span className="tabular-nums flex items-center gap-1.5 font-semibold">
                <MicrophoneStage size={15} weight="fill" aria-hidden="true" />
                <span>跟读停顿中 · {(shadowCountdownMs / 1000).toFixed(1)}s</span>
              </span>
              <button
                type="button"
                onClick={onSkipShadowPause}
                className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold text-white"
                style={{ backgroundColor: "var(--accent-primary)" }}
              >
                跳过停顿
              </button>
            </div>
          )}

          {audioError && !needsUserTapResume && (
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
          <div className="mt-1 flex items-center justify-between gap-1.5">
            {/* Practice / Repeat mode popover trigger */}
            <button
              ref={practiceTriggerRef}
              type="button"
              onClick={() => {
                setSpeedOpen(false);
                setPracticeOpen((v) => !v);
              }}
              aria-haspopup="dialog"
              aria-expanded={practiceOpen}
              aria-label={`精听复读模式，当前 ${currentPractice.title}`}
              className="flex h-11 min-w-[60px] cursor-pointer items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold transition-colors"
              style={{
                backgroundColor:
                  practiceMode === "shadow"
                    ? "var(--accent-soft)"
                    : isPracticeActive
                      ? "var(--accent-amber-bg)"
                      : "var(--bg-muted)",
                color:
                  practiceMode === "shadow"
                    ? "var(--accent-primary)"
                    : isPracticeActive
                      ? "var(--accent-amber)"
                      : "var(--ink-secondary)",
              }}
            >
              {practiceMode === "shadow" ? (
                <MicrophoneStage size={16} weight="fill" aria-hidden="true" />
              ) : practiceMode === "sentence_loop" ? (
                <RepeatOnce size={16} weight="bold" aria-hidden="true" />
              ) : (
                <Repeat size={16} weight={isPracticeActive ? "bold" : "regular"} aria-hidden="true" />
              )}
              <span>{currentPractice.shortLabel}</span>
            </button>

            {/* Prev / Replay(sentence) / Play / Next */}
            <div className="flex items-center gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={onStepPrev}
                aria-label={sentenceControlsActive ? "上一句" : "上一段"}
                className="flex h-11 w-10 cursor-pointer items-center justify-center rounded-xl transition-colors sm:w-11"
                style={{
                  backgroundColor: "var(--bg-muted)",
                  color: "var(--ink-primary)",
                }}
              >
                <SkipBack size={19} weight="fill" aria-hidden="true" />
              </button>

              {sentenceControlsActive && (
                <button
                  type="button"
                  onClick={onReplaySentence}
                  aria-label="重听本句"
                  title="重听本句"
                  className="flex h-11 w-10 cursor-pointer items-center justify-center rounded-xl transition-colors sm:w-11"
                  style={{
                    backgroundColor: "var(--bg-muted)",
                    color: "var(--accent-primary)",
                  }}
                >
                  <ArrowCounterClockwise size={18} weight="bold" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying || inShadowPause ? "暂停播放" : "开始播放"}
                className="flex h-12 w-13 cursor-pointer items-center justify-center rounded-2xl text-white shadow-sm transition-colors sm:w-14"
                style={{ backgroundColor: "var(--accent-primary)" }}
              >
                {isBuffering ? (
                  <CircleNotch size={24} className="animate-spin" aria-hidden="true" />
                ) : isPlaying || inShadowPause ? (
                  <Pause size={24} weight="fill" aria-hidden="true" />
                ) : (
                  <Play size={24} weight="fill" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={onStepNext}
                aria-label={sentenceControlsActive ? "下一句" : "下一段"}
                className="flex h-11 w-10 cursor-pointer items-center justify-center rounded-xl transition-colors sm:w-11"
                style={{
                  backgroundColor: "var(--bg-muted)",
                  color: "var(--ink-primary)",
                }}
              >
                <SkipForward size={19} weight="fill" aria-hidden="true" />
              </button>
            </div>

            {/* Playback speed popover trigger */}
            <button
              ref={speedTriggerRef}
              type="button"
              onClick={() => {
                setPracticeOpen(false);
                setSpeedOpen((v) => !v);
              }}
              aria-haspopup="dialog"
              aria-expanded={speedOpen}
              aria-label={`调节语速，当前 ${formatPlaybackRate(playbackRate)}`}
              className="tabular-nums flex h-11 min-w-[64px] cursor-pointer items-center justify-center gap-0.5 rounded-xl px-2 text-xs font-bold transition-colors"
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
