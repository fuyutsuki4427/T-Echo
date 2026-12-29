import { useEffect, useRef } from "react";
import {
  Check,
  GearSix,
  Minus,
  Moon,
  Plus,
  Sun,
  X,
} from "@phosphor-icons/react";
import type {
  BilingualLayout,
  LookupTriggerMode,
  ReadingMode,
  ShadowPauseMode,
  ShadowRepeats,
  ThemeMode,
} from "../types";
import {
  clampShadowPauseSec,
  formatShadowPauseSec,
  MAX_SHADOW_PAUSE_SEC,
  MIN_SHADOW_PAUSE_SEC,
  SHADOW_PAUSE_CUSTOM_PRESETS,
  SHADOW_PAUSE_STEP_SEC,
  stepShadowPauseSec,
} from "../lib/shadowPause";

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  bilingualLayout: BilingualLayout;
  onBilingualLayoutChange: (layout: BilingualLayout) => void;
  readingMode: ReadingMode;
  onReadingModeChange: (mode: ReadingMode) => void;
  fontSize: "sm" | "md" | "lg";
  onFontSizeChange: (size: "sm" | "md" | "lg") => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  autoFollow: boolean;
  onAutoFollowChange: (autoFollow: boolean) => void;
  lookupTrigger: LookupTriggerMode;
  onLookupTriggerChange: (mode: LookupTriggerMode) => void;
  lookupAutoSpeak: boolean;
  onLookupAutoSpeakChange: (autoSpeak: boolean) => void;
  shadowPause: ShadowPauseMode;
  onShadowPauseChange: (pause: ShadowPauseMode) => void;
  shadowPauseSec: number;
  onShadowPauseSecChange: (sec: number) => void;
  shadowRepeats: ShadowRepeats;
  onShadowRepeatsChange: (repeats: ShadowRepeats) => void;
}

const MODE_OPTIONS: { id: ReadingMode; label: string }[] = [
  { id: "bilingual", label: "双语" },
  { id: "zh_mask", label: "遮罩" },
  { id: "en_only", label: "纯英" },
];

const FONT_OPTIONS: { id: "sm" | "md" | "lg"; label: string }[] = [
  { id: "sm", label: "小" },
  { id: "md", label: "标准" },
  { id: "lg", label: "大" },
];

const SHADOW_PAUSE_OPTIONS: { id: ShadowPauseMode; label: string }[] = [
  { id: "short", label: "1.5s 短停" },
  { id: "match", label: "与句等长" },
  { id: "long", label: "4s 长停" },
  { id: "custom", label: "自定义" },
];

export function SettingsDrawer({
  open,
  onClose,
  bilingualLayout,
  onBilingualLayoutChange,
  readingMode,
  onReadingModeChange,
  fontSize,
  onFontSizeChange,
  theme,
  onThemeChange,
  autoFollow,
  onAutoFollowChange,
  lookupTrigger,
  onLookupTriggerChange,
  lookupAutoSpeak,
  onLookupAutoSpeakChange,
  shadowPause,
  onShadowPauseChange,
  shadowPauseSec,
  onShadowPauseSecChange,
  shadowRepeats,
  onShadowRepeatsChange,
}: SettingsDrawerProps) {
  const dialogRef = useRef<HTMLElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      prevFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        aria-hidden="true"
      />
      <aside
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="阅读设置"
        className="safe-top safe-bottom relative z-10 flex h-full w-[88vw] max-w-sm flex-col border-l shadow-2xl"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center gap-2">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-xl"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent-primary)",
              }}
            >
              <GearSix size={18} weight="bold" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold leading-tight" style={{ color: "var(--ink-primary)" }}>
                阅读设置
              </h2>
              <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                自定义双语排版与听读体验
              </div>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--bg-muted)", color: "var(--ink-primary)" }}
          >
            <X size={20} weight="bold" aria-hidden="true" />
          </button>
        </div>

        {/* Settings body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {/* 1. Bilingual Layout Mode */}
          <section aria-labelledby="settings-layout-heading">
            <div className="mb-2 flex items-center justify-between">
              <h3
                id="settings-layout-heading"
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: "var(--ink-secondary)" }}
              >
                双语对照布局
              </h3>
              <span className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                随时切换
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="双语对照布局">
              {/* Paragraph layout option */}
              <button
                type="button"
                role="radio"
                aria-checked={bilingualLayout === "paragraph"}
                onClick={() => onBilingualLayoutChange("paragraph")}
                className="flex cursor-pointer flex-col rounded-2xl border p-3 text-left transition-colors"
                style={{
                  backgroundColor:
                    bilingualLayout === "paragraph" ? "var(--bg-active)" : "var(--bg-canvas)",
                  borderColor:
                    bilingualLayout === "paragraph"
                      ? "var(--accent-primary)"
                      : "var(--border-subtle)",
                  borderWidth: bilingualLayout === "paragraph" ? "1.5px" : "1px",
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className="text-sm font-bold"
                    style={{
                      color:
                        bilingualLayout === "paragraph"
                          ? "var(--accent-primary)"
                          : "var(--ink-primary)",
                    }}
                  >
                    按段对照
                  </span>
                  {bilingualLayout === "paragraph" && (
                    <span
                      className="flex h-5 w-5 items-center justify-center rounded-full text-white"
                      style={{ backgroundColor: "var(--accent-primary)" }}
                    >
                      <Check size={12} weight="bold" aria-hidden="true" />
                    </span>
                  )}
                </div>

                {/* Mini schematic preview: EN block over divider over ZH block */}
                <div
                  className="my-2.5 space-y-1.5 rounded-xl border p-2"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-subtle)",
                  }}
                  aria-hidden="true"
                >
                  <div className="space-y-1">
                    <div
                      className="h-1.5 w-full rounded-full"
                      style={{ backgroundColor: "var(--ink-primary)", opacity: 0.7 }}
                    />
                    <div
                      className="h-1.5 w-4/5 rounded-full"
                      style={{ backgroundColor: "var(--ink-primary)", opacity: 0.45 }}
                    />
                  </div>
                  <div className="h-px w-full" style={{ backgroundColor: "var(--border-subtle)" }} />
                  <div className="space-y-1">
                    <div
                      className="h-1.5 w-11/12 rounded-full"
                      style={{ backgroundColor: "var(--ink-muted)", opacity: 0.55 }}
                    />
                    <div
                      className="h-1.5 w-3/5 rounded-full"
                      style={{ backgroundColor: "var(--ink-muted)", opacity: 0.4 }}
                    />
                  </div>
                </div>

                <p className="text-[11px] leading-snug" style={{ color: "var(--ink-secondary)" }}>
                  整段英文配整段中文，保留原有连贯排版
                </p>
              </button>

              {/* Sentence-by-sentence layout option */}
              <button
                type="button"
                role="radio"
                aria-checked={bilingualLayout === "sentence"}
                onClick={() => onBilingualLayoutChange("sentence")}
                className="flex cursor-pointer flex-col rounded-2xl border p-3 text-left transition-colors"
                style={{
                  backgroundColor:
                    bilingualLayout === "sentence" ? "var(--bg-active)" : "var(--bg-canvas)",
                  borderColor:
                    bilingualLayout === "sentence"
                      ? "var(--accent-primary)"
                      : "var(--border-subtle)",
                  borderWidth: bilingualLayout === "sentence" ? "1.5px" : "1px",
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className="text-sm font-bold"
                    style={{
                      color:
                        bilingualLayout === "sentence"
                          ? "var(--accent-primary)"
                          : "var(--ink-primary)",
                    }}
                  >
                    逐句对照
                  </span>
                  {bilingualLayout === "sentence" ? (
                    <span
                      className="flex h-5 w-5 items-center justify-center rounded-full text-white"
                      style={{ backgroundColor: "var(--accent-primary)" }}
                    >
                      <Check size={12} weight="bold" aria-hidden="true" />
                    </span>
                  ) : (
                    <span
                      className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent-primary)",
                      }}
                    >
                      跟读
                    </span>
                  )}
                </div>

                {/* Mini schematic preview: paired EN+ZH rows with active highlight */}
                <div
                  className="my-2.5 space-y-1.5 rounded-xl border p-2"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-subtle)",
                  }}
                  aria-hidden="true"
                >
                  <div
                    className="space-y-1 rounded-md border-l-2 px-1.5 py-1"
                    style={{
                      backgroundColor: "var(--bg-sentence)",
                      borderLeftColor: "var(--accent-primary)",
                    }}
                  >
                    <div
                      className="h-1.5 w-full rounded-full"
                      style={{ backgroundColor: "var(--ink-primary)", opacity: 0.78 }}
                    />
                    <div
                      className="h-1.5 w-3/4 rounded-full"
                      style={{ backgroundColor: "var(--ink-secondary)", opacity: 0.7 }}
                    />
                  </div>
                  <div className="space-y-1 px-1.5">
                    <div
                      className="h-1.5 w-11/12 rounded-full"
                      style={{ backgroundColor: "var(--ink-primary)", opacity: 0.45 }}
                    />
                    <div
                      className="h-1.5 w-2/3 rounded-full"
                      style={{ backgroundColor: "var(--ink-muted)", opacity: 0.45 }}
                    />
                  </div>
                </div>

                <p className="text-[11px] leading-snug" style={{ color: "var(--ink-secondary)" }}>
                  按语音分句，一句英文附带一句中文，便于定位
                </p>
              </button>
            </div>
          </section>

          {/* 2. Reading Mode */}
          <section aria-labelledby="settings-mode-heading">
            <h3
              id="settings-mode-heading"
              className="mb-2 text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--ink-secondary)" }}
            >
              译文显示模式
            </h3>
            <div
              className="grid grid-cols-3 gap-1 rounded-xl p-1"
              style={{ backgroundColor: "var(--bg-muted)" }}
            >
              {MODE_OPTIONS.map((opt) => {
                const active = readingMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onReadingModeChange(opt.id)}
                    className="h-10 cursor-pointer rounded-lg text-xs font-semibold transition-colors"
                    style={{
                      backgroundColor: active ? "var(--bg-surface)" : "transparent",
                      color: active ? "var(--accent-primary)" : "var(--ink-secondary)",
                      boxShadow: active ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Font Size */}
          <section aria-labelledby="settings-font-heading">
            <h3
              id="settings-font-heading"
              className="mb-2 text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--ink-secondary)" }}
            >
              正文字号
            </h3>
            <div
              className="grid grid-cols-3 gap-1 rounded-xl p-1"
              style={{ backgroundColor: "var(--bg-muted)" }}
            >
              {FONT_OPTIONS.map((opt) => {
                const active = fontSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onFontSizeChange(opt.id)}
                    className="h-10 cursor-pointer rounded-lg text-xs font-semibold transition-colors"
                    style={{
                      backgroundColor: active ? "var(--bg-surface)" : "transparent",
                      color: active ? "var(--accent-primary)" : "var(--ink-secondary)",
                      boxShadow: active ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. Theme */}
          <section aria-labelledby="settings-theme-heading">
            <h3
              id="settings-theme-heading"
              className="mb-2 text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--ink-secondary)" }}
            >
              外观主题
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onThemeChange("light")}
                className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: theme === "light" ? "var(--bg-active)" : "var(--bg-canvas)",
                  borderColor:
                    theme === "light" ? "var(--accent-primary)" : "var(--border-subtle)",
                  color: theme === "light" ? "var(--accent-primary)" : "var(--ink-secondary)",
                }}
              >
                <Sun size={17} weight={theme === "light" ? "fill" : "regular"} aria-hidden="true" />
                浅色护眼
              </button>
              <button
                type="button"
                onClick={() => onThemeChange("dark")}
                className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: theme === "dark" ? "var(--bg-active)" : "var(--bg-canvas)",
                  borderColor:
                    theme === "dark" ? "var(--accent-primary)" : "var(--border-subtle)",
                  color: theme === "dark" ? "var(--accent-primary)" : "var(--ink-secondary)",
                }}
              >
                <Moon size={17} weight={theme === "dark" ? "fill" : "regular"} aria-hidden="true" />
                深色夜间
              </button>
            </div>
          </section>

          {/* 5. Auto-follow toggle */}
          <section
            className="flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-3"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
                播放自动跟随
              </div>
              <div className="mt-0.5 text-[11px] leading-snug" style={{ color: "var(--ink-muted)" }}>
                逐句模式下随当前句平滑居中，按段模式随段落滚动
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoFollow}
              aria-label="播放自动跟随"
              onClick={() => onAutoFollowChange(!autoFollow)}
              className="relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors"
              style={{
                backgroundColor: autoFollow ? "var(--accent-primary)" : "var(--bg-muted)",
              }}
            >
              <span
                className="block h-6 w-6 rounded-full bg-white shadow-sm transition-transform"
                style={{
                  transform: autoFollow ? "translateX(20px)" : "translateX(0px)",
                }}
              />
            </button>
          </section>

          {/* 5b. Word/Phrase lookup interaction preference */}
          <section aria-labelledby="settings-lookup-heading" className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3
                id="settings-lookup-heading"
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: "var(--ink-secondary)" }}
              >
                查词触发方式
              </h3>
              <span className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                短语自动整组识别
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="查词触发方式">
              {(
                [
                  {
                    id: "dblclick" as const,
                    title: "双击查词",
                    desc: "双击单词显示释义发音，不影响日常复制",
                  },
                  {
                    id: "longpress" as const,
                    title: "长按查词",
                    desc: "按住单词约 0.4 秒查义，单击立即播句",
                  },
                ] as const
              ).map((opt) => {
                const active = lookupTrigger === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onLookupTriggerChange(opt.id)}
                    className="flex cursor-pointer flex-col rounded-2xl border p-3 text-left transition-colors"
                    style={{
                      backgroundColor: active ? "var(--bg-active)" : "var(--bg-canvas)",
                      borderColor: active ? "var(--accent-primary)" : "var(--border-subtle)",
                      borderWidth: active ? "1.5px" : "1px",
                    }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="text-sm font-bold"
                        style={{
                          color: active ? "var(--accent-primary)" : "var(--ink-primary)",
                        }}
                      >
                        {opt.title}
                      </span>
                      {active && (
                        <span
                          className="flex h-5 w-5 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: "var(--accent-primary)" }}
                        >
                          <Check size={12} weight="bold" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <p
                      className="mt-1.5 text-[11px] leading-snug"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            <div
              className="flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold" style={{ color: "var(--ink-primary)" }}>
                  查词自动朗读发音
                </div>
                <div className="mt-0.5 text-[11px] leading-snug" style={{ color: "var(--ink-muted)" }}>
                  弹出释义卡片时自动播放单词或短语发音
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={lookupAutoSpeak}
                aria-label="查词自动朗读发音"
                onClick={() => onLookupAutoSpeakChange(!lookupAutoSpeak)}
                className="relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors"
                style={{
                  backgroundColor: lookupAutoSpeak
                    ? "var(--accent-primary)"
                    : "var(--bg-muted)",
                }}
              >
                <span
                  className="block h-6 w-6 rounded-full bg-white shadow-sm transition-transform"
                  style={{
                    transform: lookupAutoSpeak ? "translateX(20px)" : "translateX(0px)",
                  }}
                />
              </button>
            </div>
          </section>

          {/* 6. Shadowing practice settings */}
          <section aria-labelledby="settings-shadow-heading" className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3
                id="settings-shadow-heading"
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: "var(--ink-secondary)" }}
              >
                跟读练习节奏
              </h3>
              <span className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                底部选「跟读」生效
              </span>
            </div>

            <div>
              <div className="mb-1.5 text-[11px]" style={{ color: "var(--ink-muted)" }}>
                每句播完后留白停顿
              </div>
              <div
                className="grid grid-cols-2 gap-1 rounded-xl p-1"
                style={{ backgroundColor: "var(--bg-muted)" }}
              >
                {SHADOW_PAUSE_OPTIONS.map((opt) => {
                  const active = shadowPause === opt.id;
                  const label =
                    opt.id === "custom"
                      ? `自定义 · ${formatShadowPauseSec(shadowPauseSec)}`
                      : opt.label;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onShadowPauseChange(opt.id)}
                      aria-pressed={active}
                      className="tabular-nums h-9 cursor-pointer rounded-lg px-2 text-xs font-semibold transition-colors"
                      style={{
                        backgroundColor: active ? "var(--bg-surface)" : "transparent",
                        color: active ? "var(--accent-primary)" : "var(--ink-secondary)",
                        boxShadow: active ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {shadowPause === "custom" && (() => {
                const normalizedSec = clampShadowPauseSec(shadowPauseSec);
                const pausePct = Math.min(
                  100,
                  Math.max(
                    0,
                    ((normalizedSec - MIN_SHADOW_PAUSE_SEC) /
                      (MAX_SHADOW_PAUSE_SEC - MIN_SHADOW_PAUSE_SEC)) *
                      100
                  )
                );
                const canDecrease = normalizedSec > MIN_SHADOW_PAUSE_SEC + 0.001;
                const canIncrease = normalizedSec < MAX_SHADOW_PAUSE_SEC - 0.001;
                return (
                  <div
                    className="mt-2.5 rounded-xl border p-3"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span
                        className="text-[11px] font-semibold"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        自定义停顿时长
                      </span>
                      <span
                        className="tabular-nums rounded-md px-2 py-0.5 text-xs font-bold"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent-primary)",
                        }}
                      >
                        {formatShadowPauseSec(normalizedSec)}
                      </span>
                    </div>

                    <div
                      className="grid grid-cols-5 gap-1"
                      role="group"
                      aria-label="常用自定义停顿时长"
                    >
                      {SHADOW_PAUSE_CUSTOM_PRESETS.map((preset) => {
                        const presetActive = Math.abs(normalizedSec - preset) < 0.001;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => onShadowPauseSecChange(preset)}
                            aria-pressed={presetActive}
                            className="tabular-nums flex h-8 cursor-pointer items-center justify-center rounded-lg border text-xs font-bold transition-colors"
                            style={{
                              backgroundColor: presetActive
                                ? "var(--accent-soft)"
                                : "var(--bg-muted)",
                              borderColor: presetActive
                                ? "var(--accent-primary)"
                                : "transparent",
                              color: presetActive
                                ? "var(--accent-primary)"
                                : "var(--ink-primary)",
                            }}
                          >
                            {formatShadowPauseSec(preset)}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!canDecrease}
                        onClick={() =>
                          onShadowPauseSecChange(stepShadowPauseSec(normalizedSec, -1))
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
                          aria-label="自定义跟读停顿秒数"
                          min={MIN_SHADOW_PAUSE_SEC}
                          max={MAX_SHADOW_PAUSE_SEC}
                          step={SHADOW_PAUSE_STEP_SEC}
                          value={normalizedSec}
                          onChange={(e) =>
                            onShadowPauseSecChange(clampShadowPauseSec(Number(e.target.value)))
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
                          <span>3s</span>
                          <span>15s</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!canIncrease}
                        onClick={() =>
                          onShadowPauseSecChange(stepShadowPauseSec(normalizedSec, 1))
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
                  </div>
                );
              })()}
            </div>

            <div>
              <div className="mb-1.5 text-[11px]" style={{ color: "var(--ink-muted)" }}>
                每句跟读次数
              </div>
              <div
                className="grid grid-cols-2 gap-1 rounded-xl p-1"
                style={{ backgroundColor: "var(--bg-muted)" }}
              >
                {([1, 2] as const).map((cnt) => {
                  const active = shadowRepeats === cnt;
                  return (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => onShadowRepeatsChange(cnt)}
                      className="h-9 cursor-pointer rounded-lg text-xs font-semibold transition-colors"
                      style={{
                        backgroundColor: active ? "var(--bg-surface)" : "transparent",
                        color: active ? "var(--accent-primary)" : "var(--ink-secondary)",
                        boxShadow: active ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
                      }}
                    >
                      {cnt === 1 ? "每句 1 遍" : "每句 2 遍"}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div
          className="border-t px-4 py-3 text-center text-[11px]"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--ink-muted)",
          }}
        >
          设置会自动保存在当前设备浏览器中
        </div>
      </aside>
    </div>
  );
}
