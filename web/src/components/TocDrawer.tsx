import {
  ArrowsClockwise,
  BookOpenText,
  CheckCircle,
  CloudArrowDown,
  DeviceMobile,
  SignOut,
  SpeakerHigh,
  Trash,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import type { BookManifestEntry, ChapterData, ChapterManifestEntry } from "../types";
import type { OfflineStatus } from "../lib/storage";

interface TocDrawerProps {
  open: boolean;
  onClose: () => void;
  book: BookManifestEntry;
  chapter: ChapterData;
  manifestEntry: ChapterManifestEntry;
  activeSectionId: string;
  offlineStatus: OfflineStatus;
  downloadingProgress: { done: number; total: number } | null;
  authEnabled?: boolean;
  onSelectChapter: (chapterId: string) => void;
  onJumpToSection: (sectionId: string, firstBlockId: string) => void;
  onDownloadOffline: (forceRefresh?: boolean) => void;
  onClearOffline: () => void;
  onLogout?: () => void;
}

function fmtSizeMB(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fmtMinutes(ms?: number): string {
  if (!ms) return "";
  return `${Math.max(1, Math.round(ms / 60000))} min`;
}

function fmtTimestamp(ts: number | null): string {
  if (!ts) return "";
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${mm}/${dd} ${hh}:${min}`;
}

export function TocDrawer({
  open,
  onClose,
  book,
  chapter,
  manifestEntry,
  activeSectionId,
  offlineStatus,
  downloadingProgress,
  authEnabled = false,
  onSelectChapter,
  onJumpToSection,
  onDownloadOffline,
  onClearOffline,
  onLogout,
}: TocDrawerProps) {
  if (!open) return null;

  const totalAudioBytes = manifestEntry.audio_sections.reduce((s, x) => s + x.size_bytes, 0);
  const hasMultipleChapters = book.chapters.length > 1;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="章节目录与离线下载"
        className="safe-top safe-bottom relative z-10 flex h-full w-[86vw] max-w-sm flex-col border-r shadow-2xl"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="min-w-0">
            <div
              className="truncate text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--accent-primary)" }}
            >
              T-Echo · {book.title_en}
            </div>
            <h2 className="truncate text-base font-bold" style={{ color: "var(--ink-primary)" }}>
              Ch.{chapter.order} {chapter.title_zh}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭目录"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--bg-muted)", color: "var(--ink-primary)" }}
          >
            <X size={20} weight="bold" aria-hidden="true" />
          </button>
        </div>

        {/* Offline cache card with transparent version / asset counts */}
        <div className="border-b p-4" style={{ borderColor: "var(--border-subtle)" }}>
          <div
            className="rounded-2xl border p-3.5"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: offlineStatus.hasUpdate
                ? "var(--accent-amber)"
                : "var(--border-subtle)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold" style={{ color: "var(--ink-primary)" }}>
                本章离线缓存（音频 + 插图）
              </div>
              <span className="tabular-nums text-[11px]" style={{ color: "var(--ink-muted)" }}>
                约 {fmtSizeMB(totalAudioBytes)}
              </span>
            </div>

            {offlineStatus.supported && offlineStatus.totalCount > 0 && (
              <div
                className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px]"
                style={{ color: "var(--ink-muted)" }}
              >
                <span className="tabular-nums">
                  已缓存 {offlineStatus.cachedCount}/{offlineStatus.totalCount} 项资源
                </span>
                {offlineStatus.downloadedAt && (
                  <span className="tabular-nums">
                    同步于 {fmtTimestamp(offlineStatus.downloadedAt)}
                  </span>
                )}
              </div>
            )}

            {downloadingProgress ? (
              <div className="mt-2.5">
                <div
                  className="mb-1 flex justify-between text-xs"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  <span>正在同步离线资源…</span>
                  <span className="tabular-nums">
                    {downloadingProgress.done}/{downloadingProgress.total}
                  </span>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full"
                  style={{ backgroundColor: "var(--bg-muted)" }}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.round((downloadingProgress.done / Math.max(1, downloadingProgress.total)) * 100)}%`,
                      backgroundColor: "var(--accent-primary)",
                    }}
                  />
                </div>
              </div>
            ) : offlineStatus.hasUpdate ? (
              <div className="mt-2.5 space-y-2">
                <div
                  className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium"
                  style={{
                    backgroundColor: "var(--accent-amber-bg)",
                    color: "var(--accent-amber)",
                  }}
                >
                  <WarningCircle size={15} weight="fill" className="shrink-0" aria-hidden="true" />
                  <span>
                    检测到译文或音频更新
                    {offlineStatus.staleAssetCount > 0
                      ? `（将自动清理 ${offlineStatus.staleAssetCount} 个旧缓存）`
                      : ""}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onDownloadOffline(true)}
                    className="flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-white"
                    style={{ backgroundColor: "var(--accent-primary)" }}
                  >
                    <ArrowsClockwise size={15} weight="bold" aria-hidden="true" />
                    更新离线缓存
                  </button>
                  <button
                    type="button"
                    onClick={onClearOffline}
                    className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-xl px-3 text-xs"
                    style={{ backgroundColor: "var(--bg-muted)", color: "var(--ink-secondary)" }}
                  >
                    <Trash size={14} aria-hidden="true" />
                    清除
                  </button>
                </div>
              </div>
            ) : offlineStatus.isComplete ? (
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: "var(--accent-primary)" }}
                >
                  <CheckCircle size={16} weight="fill" aria-hidden="true" />
                  {offlineStatus.downloadedAt ? "已是最新离线版" : "已全部离线就绪"}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onDownloadOffline(true)}
                    aria-label="刷新校验离线缓存"
                    className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs"
                    style={{ backgroundColor: "var(--bg-muted)", color: "var(--ink-secondary)" }}
                  >
                    <ArrowsClockwise size={14} aria-hidden="true" />
                    刷新
                  </button>
                  <button
                    type="button"
                    onClick={onClearOffline}
                    className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs"
                    style={{ backgroundColor: "var(--bg-muted)", color: "var(--ink-secondary)" }}
                  >
                    <Trash size={14} aria-hidden="true" />
                    清除
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onDownloadOffline(false)}
                disabled={!offlineStatus.supported}
                className="mt-2.5 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-xs font-semibold text-white disabled:opacity-50"
                style={{ backgroundColor: "var(--accent-primary)" }}
              >
                <CloudArrowDown size={18} weight="bold" aria-hidden="true" />
                {offlineStatus.supported ? "一键缓存本章以便无网学习" : "当前环境不支持离线缓存"}
              </button>
            )}

            <p
              className="mt-2.5 flex items-start gap-1.5 text-[11px] leading-relaxed"
              style={{ color: "var(--ink-muted)" }}
            >
              <DeviceMobile size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                iOS Safari 用户建议点击底部分享图标 →「添加到主屏幕」，可获得全屏 App 体验并防止系统定期清理离线缓存。
              </span>
            </p>
          </div>
        </div>

        {/* Scrollable navigation body: optional multi-chapter switcher + current chapter sections */}
        <nav className="flex-1 overflow-y-auto p-3" aria-label="章节与小节导航">
          {hasMultipleChapters && (
            <div className="mb-4">
              <div
                className="mb-2 flex items-center gap-1.5 px-2 text-xs font-semibold"
                style={{ color: "var(--ink-muted)" }}
              >
                <BookOpenText size={14} aria-hidden="true" />
                <span>本书章节（共 {book.chapters.length} 章）</span>
              </div>
              <ul className="space-y-1">
                {book.chapters.map((ch) => {
                  const isCurrent = ch.chapter_id === chapter.chapter_id;
                  return (
                    <li key={ch.chapter_id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (!isCurrent) onSelectChapter(ch.chapter_id);
                          onClose();
                        }}
                        className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors"
                        style={{
                          backgroundColor: isCurrent ? "var(--bg-active)" : "transparent",
                          color: isCurrent ? "var(--accent-primary)" : "var(--ink-primary)",
                        }}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">
                            Ch.{ch.order} {ch.title_zh}
                          </div>
                          <div className="truncate text-xs" style={{ color: "var(--ink-muted)" }}>
                            {ch.title_en}
                          </div>
                        </div>
                        <span
                          className="tabular-nums shrink-0 text-xs"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {fmtMinutes(ch.duration_ms)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="mb-2 px-2 text-xs font-semibold" style={{ color: "var(--ink-muted)" }}>
            小节导航（共 {chapter.sections.length} 节）
          </div>
          <ul className="space-y-1">
            {chapter.sections.map((sec, idx) => {
              const active = sec.section_id === activeSectionId;
              return (
                <li key={sec.section_id}>
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToSection(sec.section_id, sec.first_block_id);
                      onClose();
                    }}
                    className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors"
                    style={{
                      backgroundColor: active ? "var(--bg-active)" : "transparent",
                      color: active ? "var(--accent-primary)" : "var(--ink-primary)",
                    }}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {idx + 1}. {sec.title_zh}
                      </div>
                      <div className="truncate text-xs" style={{ color: "var(--ink-muted)" }}>
                        {sec.title_en}
                      </div>
                    </div>
                    <div
                      className="flex shrink-0 items-center gap-1.5 text-xs"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      <span className="tabular-nums">{fmtMinutes(sec.duration_ms)}</span>
                      {active && (
                        <SpeakerHigh
                          size={15}
                          weight="fill"
                          style={{ color: "var(--accent-primary)" }}
                        />
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {authEnabled && onLogout && (
          <div className="border-t p-3" style={{ borderColor: "var(--border-subtle)" }}>
            <button
              type="button"
              onClick={() => {
                onClose();
                onLogout();
              }}
              className="flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-medium"
              style={{
                backgroundColor: "var(--bg-muted)",
                color: "var(--ink-secondary)",
              }}
            >
              <SignOut size={15} weight="bold" aria-hidden="true" />
              锁定并退出登录
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
