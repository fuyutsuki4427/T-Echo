import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, ArrowsLeftRight, SpeakerHigh, Star, X } from "@phosphor-icons/react";
import type { LookupTarget, TermEntry, VocabEntry } from "../types";

export interface ActiveLookupAnchor {
  target: LookupTarget;
  rect: {
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
    height: number;
  };
}

interface TermPopoverProps {
  anchor: ActiveLookupAnchor | null;
  starredIds: string[];
  speakingId: string | null;
  onClose: (reason?: "outside-pointerdown" | "explicit") => void;
  onSpeakTerm: (term: TermEntry) => void;
  onSpeakVocab: (entry: VocabEntry) => void;
  onToggleStar: (id: string) => void;
  onOpenInGlossary: (query: string) => void;
}

const POPOVER_MARGIN = 12;
const GAP_Y = 8;
const TOP_SAFE = 66;
const BOTTOM_DOCK_SAFE = 132;

export function TermPopover({
  anchor,
  starredIds,
  speakingId,
  onClose,
  onSpeakTerm,
  onSpeakVocab,
  onToggleStar,
  onOpenInGlossary,
}: TermPopoverProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [showFallbackWord, setShowFallbackWord] = useState(false);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    placement: "below" | "above";
    arrowLeft: number;
  } | null>(null);

  // Reset single-word toggle whenever the anchor changes
  useEffect(() => {
    setShowFallbackWord(false);
  }, [anchor]);

  useLayoutEffect(() => {
    if (!anchor) {
      setPos(null);
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.min(312, vw - POPOVER_MARGIN * 2);
    const measuredH = cardRef.current?.offsetHeight || 164;

    const anchorCenterX = anchor.rect.left + anchor.rect.width / 2;
    const clampedLeft = Math.max(
      POPOVER_MARGIN,
      Math.min(anchorCenterX - cardW / 2, vw - cardW - POPOVER_MARGIN)
    );
    const arrowLeft = Math.max(
      18,
      Math.min(anchorCenterX - clampedLeft, cardW - 18)
    );

    const spaceBelow = vh - BOTTOM_DOCK_SAFE - anchor.rect.bottom;
    const spaceAbove = anchor.rect.top - TOP_SAFE;

    let placement: "below" | "above" = "below";
    let top = anchor.rect.bottom + GAP_Y;

    if (spaceBelow < measuredH + GAP_Y && spaceAbove > spaceBelow) {
      placement = "above";
      top = Math.max(TOP_SAFE, anchor.rect.top - measuredH - GAP_Y);
    } else {
      top = Math.min(
        vh - BOTTOM_DOCK_SAFE - measuredH,
        Math.max(TOP_SAFE, anchor.rect.bottom + GAP_Y)
      );
    }

    setPos({ top, left: clampedLeft, placement, arrowLeft });
  }, [anchor, showFallbackWord]);

  // Dismiss on outside tap, Escape key, or meaningful scroll
  useEffect(() => {
    if (!anchor) return;
    const startScrollY = window.scrollY;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (cardRef.current?.contains(target)) return;
      if (target.closest("[data-term-trigger='true']")) return;
      onClose("outside-pointerdown");
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    const handleScroll = () => {
      if (Math.abs(window.scrollY - startScrollY) > 36) {
        onClose();
      }
    };

    const handleResize = () => onClose();

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleResize);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleResize);
    };
  }, [anchor, onClose]);

  if (!anchor) return null;

  const { target } = anchor;
  const isTerm = target.kind === "term";
  const activeVocab: VocabEntry | null =
    target.kind === "vocab"
      ? showFallbackWord && target.fallbackWord
        ? target.fallbackWord.entry
        : target.entry
      : null;

  const itemId = isTerm ? target.term.id : activeVocab!.id;
  const headword = isTerm ? target.term.en : activeVocab!.en;
  const meaningZh = isTerm ? target.term.zh : activeVocab!.zh;
  const note = isTerm ? target.term.note : activeVocab!.note;
  const ipa = !isTerm ? activeVocab?.ipa : undefined;
  const posTag = !isTerm ? activeVocab?.pos : undefined;
  const surfaceText =
    target.kind === "vocab"
      ? showFallbackWord && target.fallbackWord
        ? target.fallbackWord.surfaceText
        : target.surfaceText
      : null;

  const showSurfaceHint =
    Boolean(surfaceText) &&
    surfaceText!.toLowerCase() !== headword.toLowerCase();

  const isStarred = starredIds.includes(itemId);
  const isSpeaking = speakingId === itemId;

  const badgeLabel = isTerm
    ? "农机术语"
    : activeVocab?.kind === "phrase"
      ? "短语搭配"
      : "词汇";

  const handleSpeak = () => {
    if (isTerm) {
      onSpeakTerm(target.term);
    } else if (activeVocab) {
      onSpeakVocab(activeVocab);
    }
  };

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label={`释义：${headword}`}
      className="term-popover-anim fixed z-40 rounded-2xl border px-3.5 py-3 shadow-xl backdrop-blur-md"
      style={{
        width: "min(312px, calc(100vw - 24px))",
        top: pos ? `${pos.top}px` : `${anchor.rect.bottom + GAP_Y}px`,
        left: pos ? `${pos.left}px` : "12px",
        visibility: pos ? "visible" : "hidden",
        backgroundColor: "var(--bg-popover)",
        borderColor: "var(--border-active)",
      }}
    >
      {/* Subtle directional caret */}
      {pos && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-2.5 w-2.5 border"
          style={{
            left: `${pos.arrowLeft - 5}px`,
            top: pos.placement === "below" ? "-6px" : "auto",
            bottom: pos.placement === "above" ? "-6px" : "auto",
            transform: "rotate(45deg)",
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-active)",
            borderRightColor:
              pos.placement === "below" ? "transparent" : "var(--border-active)",
            borderBottomColor:
              pos.placement === "below" ? "transparent" : "var(--border-active)",
            borderLeftColor:
              pos.placement === "above" ? "transparent" : "var(--border-active)",
            borderTopColor:
              pos.placement === "above" ? "transparent" : "var(--border-active)",
          }}
        />
      )}

      {/* Top row: headword + actions */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="text-[15px] font-bold leading-snug"
              style={{ color: "var(--ink-primary)" }}
            >
              {headword}
            </span>
            <span
              className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
              style={{
                backgroundColor:
                  badgeLabel === "短语搭配"
                    ? "var(--accent-amber-bg)"
                    : "var(--accent-soft)",
                color:
                  badgeLabel === "短语搭配"
                    ? "var(--accent-amber)"
                    : "var(--accent-primary)",
              }}
            >
              {badgeLabel}
            </span>
          </div>

          {(ipa || posTag || showSurfaceHint) && (
            <div
              className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px]"
              style={{ color: "var(--ink-muted)" }}
            >
              {ipa && <span className="font-mono">{ipa}</span>}
              {posTag && <span className="italic">{posTag}</span>}
              {showSurfaceHint && (
                <span>文中：{surfaceText}</span>
              )}
            </div>
          )}

          <div
            className="mt-1 text-[13.5px] font-semibold leading-snug"
            style={{ color: "var(--accent-primary)" }}
          >
            {meaningZh}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleSpeak}
            aria-label={`朗读 ${headword}`}
            title="朗读发音"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors"
            style={{
              backgroundColor: isSpeaking ? "var(--accent-primary)" : "var(--accent-soft)",
              color: isSpeaking ? "#ffffff" : "var(--accent-primary)",
            }}
          >
            <SpeakerHigh
              size={16}
              weight={isSpeaking ? "fill" : "bold"}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => onToggleStar(itemId)}
            aria-label={isStarred ? `取消收藏 ${headword}` : `收藏 ${headword}`}
            aria-pressed={isStarred}
            title={isStarred ? "移出生词本" : "加入生词本"}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors"
            style={{
              backgroundColor: isStarred ? "var(--accent-amber-bg)" : "var(--bg-muted)",
              color: isStarred ? "var(--accent-amber)" : "var(--ink-muted)",
            }}
          >
            <Star size={16} weight={isStarred ? "fill" : "regular"} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onClose("explicit")}
            aria-label="关闭释义气泡"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg"
            style={{ backgroundColor: "var(--bg-muted)", color: "var(--ink-muted)" }}
          >
            <X size={15} weight="bold" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Optional concise technical note */}
      {note && (
        <p
          className="mt-2 text-xs leading-relaxed"
          style={{ color: "var(--ink-secondary)" }}
        >
          {note}
        </p>
      )}

      {/* Compact footer */}
      <div
        className="mt-2.5 flex items-center justify-between gap-2 border-t pt-2 text-[11px]"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        {isTerm ? (
          <>
            <span className="tabular-nums" style={{ color: "var(--ink-muted)" }}>
              {target.term.pages.length > 0
                ? `原书 p.${target.term.pages.slice(0, 3).join(", ")}`
                : "农机专业术语"}
            </span>
            <button
              type="button"
              onClick={() => onOpenInGlossary(target.term.en)}
              className="inline-flex cursor-pointer items-center gap-0.5 font-medium"
              style={{ color: "var(--accent-primary)" }}
            >
              术语库查看
              <ArrowRight size={12} weight="bold" aria-hidden="true" />
            </button>
          </>
        ) : target.fallbackWord ? (
          <>
            <button
              type="button"
              onClick={() => {
                const nextShowWord = !showFallbackWord;
                setShowFallbackWord(nextShowWord);
                const nextEntry = nextShowWord
                  ? target.fallbackWord!.entry
                  : target.entry;
                onSpeakVocab(nextEntry);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 font-medium transition-colors"
              style={{
                backgroundColor: "var(--bg-muted)",
                color: "var(--ink-primary)",
              }}
            >
              <ArrowsLeftRight size={12} weight="bold" aria-hidden="true" />
              {showFallbackWord
                ? `返回短语 "${target.entry.en}"`
                : `单查 "${target.fallbackWord.entry.en}"`}
            </button>
            <span style={{ color: "var(--ink-muted)" }}>
              {showFallbackWord ? "单词本义" : "整组短语释义"}
            </span>
          </>
        ) : (
          <>
            <span style={{ color: "var(--ink-muted)" }}>
              {activeVocab?.kind === "phrase" ? "短语整体识别" : "双击/长按离线词典"}
            </span>
            <button
              type="button"
              onClick={() => onOpenInGlossary(headword)}
              className="inline-flex cursor-pointer items-center gap-0.5 font-medium"
              style={{ color: "var(--accent-primary)" }}
            >
              词典查看
              <ArrowRight size={12} weight="bold" aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
