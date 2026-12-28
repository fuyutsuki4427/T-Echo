import {
  BookOpen,
  GearSix,
  List,
  Moon,
  Sun,
  TextAa,
} from "@phosphor-icons/react";
import type { ReadingMode, ThemeMode } from "../types";

interface TopBarProps {
  chapterOrder: number;
  chapterTitleZh: string;
  chapterTitleEn: string;
  readingMode: ReadingMode;
  onReadingModeChange: (mode: ReadingMode) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  fontSize: "sm" | "md" | "lg";
  onCycleFontSize: () => void;
  onOpenToc: () => void;
  onOpenGlossary: () => void;
  onOpenSettings: () => void;
  starredCount: number;
}

const MODE_LABELS: { id: ReadingMode; label: string }[] = [
  { id: "bilingual", label: "双语" },
  { id: "zh_mask", label: "遮罩" },
  { id: "en_only", label: "纯英" },
];

export function TopBar({
  chapterOrder,
  chapterTitleZh,
  chapterTitleEn,
  readingMode,
  onReadingModeChange,
  theme,
  onToggleTheme,
  fontSize,
  onCycleFontSize,
  onOpenToc,
  onOpenGlossary,
  onOpenSettings,
  starredCount,
}: TopBarProps) {
  return (
    <header
      className="sticky top-0 z-30 safe-top border-b backdrop-blur-md"
      style={{
        backgroundColor: "color-mix(in srgb, var(--bg-surface) 92%, transparent)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-1.5 px-2.5 py-2 sm:gap-2 sm:px-5">
        {/* Left: TOC button + Chapter title */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            onClick={onOpenToc}
            aria-label="打开章节目录与离线下载"
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors sm:h-11 sm:w-11"
            style={{
              backgroundColor: "var(--bg-muted)",
              color: "var(--ink-primary)",
            }}
          >
            <List size={21} weight="bold" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <div
              className="truncate text-[13px] font-semibold leading-tight sm:text-sm"
              style={{ color: "var(--ink-primary)" }}
            >
              Ch.{chapterOrder} {chapterTitleZh}
            </div>
            <div
              className="truncate text-[11px] leading-tight"
              style={{ color: "var(--ink-muted)" }}
            >
              {chapterTitleEn}
            </div>
          </div>
        </div>

        {/* Right: Mode switcher + Glossary + Font + Theme */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <div
            role="tablist"
            aria-label="阅读模式"
            className="flex items-center rounded-xl p-0.5"
            style={{ backgroundColor: "var(--bg-muted)" }}
          >
            {MODE_LABELS.map((m) => {
              const active = readingMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onReadingModeChange(m.id)}
                  className="h-9 cursor-pointer rounded-lg px-2 text-xs font-medium transition-colors sm:px-2.5"
                  style={{
                    backgroundColor: active ? "var(--bg-surface)" : "transparent",
                    color: active ? "var(--accent-primary)" : "var(--ink-secondary)",
                    boxShadow: active ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
                  }}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenGlossary}
            aria-label="打开专业术语词典"
            className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl transition-colors sm:h-11 sm:w-11"
            style={{
              backgroundColor: "var(--bg-muted)",
              color: "var(--ink-primary)",
            }}
          >
            <BookOpen size={19} weight="regular" aria-hidden="true" />
            {starredCount > 0 && (
              <span
                className="tabular-nums absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
                style={{ backgroundColor: "var(--accent-primary)" }}
              >
                {starredCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onCycleFontSize}
            aria-label={`切换字号（当前 ${fontSize}）`}
            className="hidden h-11 w-11 cursor-pointer items-center justify-center rounded-xl transition-colors sm:flex"
            style={{
              backgroundColor: "var(--bg-muted)",
              color: "var(--ink-primary)",
            }}
          >
            <TextAa size={20} weight="regular" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === "light" ? "切换到深色模式" : "切换到浅色模式"}
            className="hidden h-11 w-11 cursor-pointer items-center justify-center rounded-xl transition-colors sm:flex"
            style={{
              backgroundColor: "var(--bg-muted)",
              color: "var(--ink-primary)",
            }}
          >
            {theme === "light" ? (
              <Moon size={19} weight="regular" aria-hidden="true" />
            ) : (
              <Sun size={19} weight="regular" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="打开阅读设置"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl transition-colors sm:h-11 sm:w-11"
            style={{
              backgroundColor: "var(--bg-muted)",
              color: "var(--ink-primary)",
            }}
          >
            <GearSix size={19} weight="regular" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
