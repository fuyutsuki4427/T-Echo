import { useEffect, useMemo, useState } from "react";
import { MagnifyingGlass, SpeakerHigh, Star, X } from "@phosphor-icons/react";
import type { TermEntry } from "../types";

interface GlossaryDrawerProps {
  open: boolean;
  onClose: () => void;
  terms: TermEntry[];
  starredIds: string[];
  speakingTermId: string | null;
  onToggleStar: (termId: string) => void;
  onSpeakTerm: (term: TermEntry) => void;
  initialQuery?: string;
}

type FilterTab = "chapter" | "starred" | "all";

export function GlossaryDrawer({
  open,
  onClose,
  terms,
  starredIds,
  speakingTermId,
  onToggleStar,
  onSpeakTerm,
  initialQuery = "",
}: GlossaryDrawerProps) {
  const [query, setQuery] = useState(initialQuery);
  const [tab, setTab] = useState<FilterTab>("chapter");

  useEffect(() => {
    if (open && initialQuery) {
      setQuery(initialQuery);
      setTab("all");
    }
  }, [open, initialQuery]);

  const starredSet = useMemo(() => new Set(starredIds), [starredIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return terms.filter((t) => {
      if (tab === "starred" && !starredSet.has(t.id)) return false;
      if (tab === "chapter" && !(t.chapter_ids?.includes("ch06"))) return false;
      if (!q) return true;
      return (
        t.en.toLowerCase().includes(q) ||
        t.zh.toLowerCase().includes(q) ||
        (t.aliases?.some((a) => a.toLowerCase().includes(q)) ?? false)
      );
    });
  }, [terms, tab, query, starredSet]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="专业术语词典与收藏"
        className="safe-top safe-bottom relative z-10 flex h-full w-[90vw] max-w-md flex-col border-l shadow-2xl"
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
            <h2 className="text-base font-bold" style={{ color: "var(--ink-primary)" }}>
              农机专业术语库
            </h2>
            <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
              共收录 {terms.length} 条 · 已收藏 {starredIds.length} 条
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭术语库"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--bg-muted)", color: "var(--ink-primary)" }}
          >
            <X size={20} weight="bold" aria-hidden="true" />
          </button>
        </div>

        {/* Search + Filter tabs */}
        <div className="space-y-2.5 border-b p-3.5" style={{ borderColor: "var(--border-subtle)" }}>
          <div className="relative">
            <MagnifyingGlass
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2"
              style={{ color: "var(--ink-muted)", transform: "translateY(-50%)" }}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索英文或中文术语（如 PTO、rockshaft、离合器）…"
              className="h-11 w-full rounded-xl border pl-10 pr-3 text-sm outline-none"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
                color: "var(--ink-primary)",
              }}
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5 rounded-xl p-1" style={{ backgroundColor: "var(--bg-muted)" }}>
            {[
              { id: "chapter" as const, label: "本章高频" },
              { id: "starred" as const, label: `生词本 (${starredIds.length})` },
              { id: "all" as const, label: "全书术语" },
            ].map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className="h-9 cursor-pointer rounded-lg text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: active ? "var(--bg-surface)" : "transparent",
                    color: active ? "var(--accent-primary)" : "var(--ink-secondary)",
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-3">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-sm" style={{ color: "var(--ink-muted)" }}>
              {tab === "starred" ? "还没有收藏的术语，点击星标即可加入生词本" : "没有找到匹配的术语"}
            </div>
          ) : (
            <ul className="space-y-2">
              {filtered.slice(0, 150).map((t) => {
                const isStarred = starredSet.has(t.id);
                const isSpeaking = speakingTermId === t.id;
                return (
                  <li
                    key={t.id}
                    className="flex items-start justify-between gap-2 rounded-xl border p-3"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: isSpeaking ? "var(--border-active)" : "var(--border-subtle)",
                    }}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
                        {t.en}
                      </div>
                      <div className="mt-0.5 text-sm" style={{ color: "var(--accent-primary)" }}>
                        {t.zh}
                      </div>
                      {t.note && (
                        <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                          {t.note}
                        </p>
                      )}
                      {t.pages.length > 0 && (
                        <div className="tabular-nums mt-1 text-[11px]" style={{ color: "var(--ink-muted)" }}>
                          原书页码: p.{t.pages.slice(0, 5).join(", ")}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSpeakTerm(t)}
                        aria-label={`朗读术语 ${t.en}`}
                        title="朗读发音"
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl transition-colors"
                        style={{
                          backgroundColor: isSpeaking ? "var(--accent-primary)" : "var(--accent-soft)",
                          color: isSpeaking ? "#ffffff" : "var(--accent-primary)",
                        }}
                      >
                        <SpeakerHigh
                          size={18}
                          weight={isSpeaking ? "fill" : "bold"}
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleStar(t.id)}
                        aria-label={isStarred ? `取消收藏 ${t.en}` : `收藏术语 ${t.en}`}
                        aria-pressed={isStarred}
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl"
                        style={{
                          backgroundColor: isStarred ? "var(--accent-amber-bg)" : "var(--bg-muted)",
                          color: isStarred ? "var(--accent-amber)" : "var(--ink-muted)",
                        }}
                      >
                        <Star size={18} weight={isStarred ? "fill" : "regular"} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
