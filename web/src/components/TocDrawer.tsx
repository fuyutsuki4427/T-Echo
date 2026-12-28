import {
  CheckCircle,
  CloudArrowDown,
  DeviceMobile,
  SignOut,
  SpeakerHigh,
  Trash,
  X,
} from "@phosphor-icons/react";
import type { ChapterData, ChapterManifestEntry } from "../types";
import type { OfflineStatus } from "../lib/storage";

interface TocDrawerProps {
  open: boolean;
  onClose: () => void;
  chapter: ChapterData;
  manifestEntry: ChapterManifestEntry;
  activeSectionId: string;
  offlineStatus: OfflineStatus;
  downloadingProgress: { done: number; total: number } | null;
  authEnabled?: boolean;
  onJumpToSection: (sectionId: string, firstBlockId: string) => void;
  onDownloadOffline: () => void;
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

export function TocDrawer({
  open,
  onClose,
  chapter,
  manifestEntry,
  activeSectionId,
  offlineStatus,
  downloadingProgress,
  authEnabled = false,
  onJumpToSection,
  onDownloadOffline,
  onClearOffline,
  onLogout,
}: TocDrawerProps) {
  if (!open) return null;

  const totalAudioBytes = manifestEntry.audio_sections.reduce((s, x) => s + x.size_bytes, 0);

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
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--accent-primary)" }}>
              T-Echo · FMO Tractors
            </div>
            <h2 className="text-base font-bold" style={{ color: "var(--ink-primary)" }}>
              Ch.{chapter.order} {chapter.title_zh}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭目录"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--bg-muted)", color: "var(--ink-primary)" }}
          >
            <X size={20} weight="bold" aria-hidden="true" />
          </button>
        </div>

        {/* Offline cache card */}
        <div className="border-b p-4" style={{ borderColor: "var(--border-subtle)" }}>
          <div
            className="rounded-2xl border p-3.5"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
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

            {downloadingProgress ? (
              <div className="mt-2.5">
                <div className="mb-1 flex justify-between text-xs" style={{ color: "var(--ink-secondary)" }}>
                  <span>正在缓存到本地…</span>
                  <span className="tabular-nums">
                    {downloadingProgress.done}/{downloadingProgress.total}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full" style={{ backgroundColor: "var(--bg-muted)" }}>
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.round((downloadingProgress.done / Math.max(1, downloadingProgress.total)) * 100)}%`,
                      backgroundColor: "var(--accent-primary)",
                    }}
                  />
                </div>
              </div>
            ) : offlineStatus.isComplete ? (
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: "var(--accent-primary)" }}
                >
                  <CheckCircle size={16} weight="fill" aria-hidden="true" />
                  已全部离线就绪
                </span>
                <button
                  type="button"
                  onClick={onClearOffline}
                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs"
                  style={{ backgroundColor: "var(--bg-muted)", color: "var(--ink-secondary)" }}
                >
                  <Trash size={14} aria-hidden="true" />
                  清除缓存
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onDownloadOffline}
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

        {/* Section list */}
        <nav className="flex-1 overflow-y-auto p-3" aria-label="本章小节列表">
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
                    <div className="flex shrink-0 items-center gap-1.5 text-xs" style={{ color: "var(--ink-muted)" }}>
                      <span className="tabular-nums">{fmtMinutes(sec.duration_ms)}</span>
                      {active && <SpeakerHigh size={15} weight="fill" style={{ color: "var(--accent-primary)" }} />}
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
