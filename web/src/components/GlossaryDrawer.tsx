import { useEffect, useMemo, useState } from "react";
import { MagnifyingGlass, SpeakerHigh, Star, X } from "@phosphor-icons/react";
import type { TermEntry, VocabEntry } from "../types";

interface GlossaryDrawerProps {
  open: boolean;
  onClose: () => void;
  chapterId: string;
  terms: TermEntry[];
  vocabEntries: VocabEntry[];
  starredIds: string[];
  speakingTermId: string | null;
  onToggleStar: (id: string) => void;
  onSpeakTerm: (term: TermEntry) => void;
  onSpeakVocab: (entry: VocabEntry) => void;
  initialQuery?: string;
}

type FilterTab = "chapter" | "phrases" | "starred" | "all";

type UnifiedItem =
  | {
      id: string;
      badge: "术语";
      en: string;
      zh: string;
      ipa?: string;
      pos?: string;
      note?: string;
      pages?: number[];
      chapterIds?: string[];
      searchExtra: string[];
      kind: "term";
      raw: TermEntry;
    }
  | {
      id: string;
      badge: "短语" | "单词";
      en: string;
      zh: string;
      ipa?: string;
      pos?: string;
      note?: string;
      pages?: number[];
      chapterIds?: string[];
      searchExtra: string[];
      kind: "vocab";
      raw: VocabEntry;
    };

export function GlossaryDrawer({
  open,
  onClose,
  chapterId,
  terms,
  vocabEntries,
  starredIds,
  speakingTermId,
  onToggleStar,
  onSpeakTerm,
  onSpeakVocab,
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

  const unifiedItems = useMemo<UnifiedItem[]>(() => {
    const out: UnifiedItem[] = [];
    for (const t of terms) {
      out.push({
        id: t.id,
        badge: "术语",
        en: t.en,
        zh: t.zh,
        note: t.note,
        pages: t.pages,
        chapterIds: t.chapter_ids,
        searchExtra: t.aliases || [],
        kind: "term",
        raw: t,
      });
    }
    for (const v of vocabEntries) {
      out.push({
        id: v.id,
        badge: v.kind === "phrase" ? "短语" : "单词",
        en: v.en,
        zh: v.zh,
        ipa: v.ipa,
        pos: v.pos,
        note: v.note,
        chapterIds: v.chapter_ids,
        searchExtra: v.forms || [],
        kind: "vocab",
        raw: v,
      });
    }
    return out;
  }, [terms, vocabEntries]);

  const phraseCount = useMemo(
    () => vocabEntries.filter((v) => v.kind === "phrase").length,
    [vocabEntries]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return unifiedItems.filter((item) => {
      if (tab === "starred") {
        if (!starredSet.has(item.id)) return false;
      } else if (tab === "chapter") {
        if (item.kind !== "term" || !item.chapterIds?.includes(chapterId)) {
          return false;
        }
      } else if (tab === "phrases") {
        if (item.kind !== "vocab" || item.raw.kind !== "phrase") {
          return false;
        }
        if (item.chapterIds && item.chapterIds.length > 0 && !item.chapterIds.includes(chapterId)) {
          return false;
        }
      } else {
        // "all" tab: when no query, show all terms + phrases; when searching, search terms + phrases + words
        if (!q && item.kind === "vocab" && item.raw.kind === "word") {
          return false;
        }
      }

      if (!q) return true;
      return (
        item.en.toLowerCase().includes(q) ||
        item.zh.toLowerCase().includes(q) ||
        item.searchExtra.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [unifiedItems, tab, query, starredSet, chapterId]);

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
        aria-label="专业术语库与生词本"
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
              术语库与生词本
            </h2>
            <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
              术语 {terms.length} · 短语 {phraseCount} · 已收藏 {starredIds.length}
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
              placeholder="搜索术语、短语或单词（如 PTO、shut off、bleed）…"
              className="h-11 w-full rounded-xl border pl-10 pr-3 text-sm outline-none"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
                color: "var(--ink-primary)",
              }}
            />
          </div>

          <div
            className="grid grid-cols-4 gap-1 rounded-xl p-1"
            style={{ backgroundColor: "var(--bg-muted)" }}
          >
            {[
              { id: "chapter" as const, label: "本章术语" },
              { id: "phrases" as const, label: "短语搭配" },
              { id: "starred" as const, label: `生词本 (${starredIds.length})` },
              { id: "all" as const, label: "全书词表" },
            ].map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className="h-9 cursor-pointer truncate rounded-lg px-1 text-[11.5px] font-semibold transition-colors"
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
              {tab === "starred"
                ? "还没有收藏的词条，查词或浏览术语时点击星标即可加入生词本"
                : "没有找到匹配的词条"}
            </div>
          ) : (
            <ul className="space-y-2">
              {filtered.slice(0, 180).map((item) => {
                const isStarred = starredSet.has(item.id);
                const isSpeaking = speakingTermId === item.id;
                const badgeBg =
                  item.badge === "短语"
                    ? "var(--accent-amber-bg)"
                    : item.badge === "术语"
                      ? "var(--accent-soft)"
                      : "var(--bg-muted)";
                const badgeColor =
                  item.badge === "短语"
                    ? "var(--accent-amber)"
                    : item.badge === "术语"
                      ? "var(--accent-primary)"
                      : "var(--ink-secondary)";

                return (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-2 rounded-xl border p-3"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: isSpeaking ? "var(--border-active)" : "var(--border-subtle)",
                    }}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="text-sm font-semibold"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {item.en}
                        </span>
                        <span
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{ backgroundColor: badgeBg, color: badgeColor }}
                        >
                          {item.badge}
                        </span>
                      </div>

                      {(item.ipa || item.pos) && (
                        <div
                          className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px]"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {item.ipa && <span className="font-mono">{item.ipa}</span>}
                          {item.pos && <span className="italic">{item.pos}</span>}
                        </div>
                      )}

                      <div className="mt-0.5 text-sm" style={{ color: "var(--accent-primary)" }}>
                        {item.zh}
                      </div>
                      {item.note && (
                        <p
                          className="mt-1 text-xs leading-relaxed"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {item.note}
                        </p>
                      )}
                      {item.pages && item.pages.length > 0 && (
                        <div
                          className="tabular-nums mt-1 text-[11px]"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          原书页码: p.{item.pages.slice(0, 5).join(", ")}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          item.kind === "term"
                            ? onSpeakTerm(item.raw)
                            : onSpeakVocab(item.raw)
                        }
                        aria-label={`朗读 ${item.en}`}
                        title="朗读发音"
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl transition-colors"
                        style={{
                          backgroundColor: isSpeaking
                            ? "var(--accent-primary)"
                            : "var(--accent-soft)",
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
                        onClick={() => onToggleStar(item.id)}
                        aria-label={isStarred ? `取消收藏 ${item.en}` : `收藏 ${item.en}`}
                        aria-pressed={isStarred}
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl"
                        style={{
                          backgroundColor: isStarred
                            ? "var(--accent-amber-bg)"
                            : "var(--bg-muted)",
                          color: isStarred ? "var(--accent-amber)" : "var(--ink-muted)",
                        }}
                      >
                        <Star
                          size={18}
                          weight={isStarred ? "fill" : "regular"}
                          aria-hidden="true"
                        />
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
