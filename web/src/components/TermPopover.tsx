import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, SpeakerHigh, Star, X } from "@phosphor-icons/react";
import type { TermEntry } from "../types";

export interface ActiveTermAnchor {
  term: TermEntry;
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
  anchor: ActiveTermAnchor | null;
  isStarred: boolean;
  isSpeaking: boolean;
  onClose: () => void;
  onSpeak: (term: TermEntry) => void;
  onToggleStar: (termId: string) => void;
  onOpenInGlossary: (term: TermEntry) => void;
}

const POPOVER_MARGIN = 12;
const GAP_Y = 8;
const TOP_SAFE = 66;
const BOTTOM_DOCK_SAFE = 132;

export function TermPopover({
  anchor,
  isStarred,
  isSpeaking,
  onClose,
  onSpeak,
  onToggleStar,
  onOpenInGlossary,
}: TermPopoverProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    placement: "below" | "above";
    arrowLeft: number;
  } | null>(null);

  useLayoutEffect(() => {
    if (!anchor) {
      setPos(null);
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.min(296, vw - POPOVER_MARGIN * 2);
    const measuredH = cardRef.current?.offsetHeight || 148;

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
  }, [anchor]);

  // Dismiss on outside tap, Escape key, or meaningful scroll
  useEffect(() => {
    if (!anchor) return;
    const startScrollY = window.scrollY;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (cardRef.current?.contains(target)) return;
      if (target.closest("[data-term-trigger='true']")) return;
      onClose();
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
  const { term } = anchor;

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label={`术语释义：${term.en}`}
      className="term-popover-anim fixed z-40 rounded-2xl border px-3.5 py-3 shadow-xl backdrop-blur-md"
      style={{
        width: "min(296px, calc(100vw - 24px))",
        top: pos ? `${pos.top}px` : `${anchor.rect.bottom + GAP_Y}px`,
        left: pos ? `${pos.left}px` : "12px",
        visibility: pos ? "visible" : "hidden",
        backgroundColor: "color-mix(in srgb, var(--bg-surface) 95%, transparent)",
        borderColor: "var(--border-active)",
      }}
    >
      {/* Subtle directional caret */}
      {pos && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-2.5 w-2.5 rotate-45 border"
          style={{
            left: `${pos.arrowLeft - 5}px`,
            top: pos.placement === "below" ? "-6px" : "auto",
            bottom: pos.placement === "above" ? "-6px" : "auto",
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-active)",
            borderRightColor: pos.placement === "below" ? "transparent" : "var(--border-active)",
            borderBottomColor: pos.placement === "below" ? "transparent" : "var(--border-active)",
            borderLeftColor: pos.placement === "above" ? "transparent" : "var(--border-active)",
            borderTopColor: pos.placement === "above" ? "transparent" : "var(--border-active)",
          }}
        />
      )}

      {/* Top row: term + pronounce + star + close */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div
            className="text-[14.5px] font-bold leading-snug"
            style={{ color: "var(--ink-primary)" }}
          >
            {term.en}
          </div>
          <div
            className="mt-0.5 text-[13.5px] font-semibold leading-snug"
            style={{ color: "var(--accent-primary)" }}
          >
            {term.zh}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onSpeak(term)}
            aria-label={`朗读术语 ${term.en}`}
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
            onClick={() => onToggleStar(term.id)}
            aria-label={isStarred ? `取消收藏 ${term.en}` : `收藏术语 ${term.en}`}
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
            onClick={onClose}
            aria-label="关闭释义气泡"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg"
            style={{ backgroundColor: "var(--bg-muted)", color: "var(--ink-muted)" }}
          >
            <X size={15} weight="bold" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Optional concise technical note */}
      {term.note && (
        <p
          className="mt-2 text-xs leading-relaxed"
          style={{ color: "var(--ink-secondary)" }}
        >
          {term.note}
        </p>
      )}

      {/* Compact footer */}
      <div
        className="mt-2.5 flex items-center justify-between border-t pt-2 text-[11px]"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <span className="tabular-nums" style={{ color: "var(--ink-muted)" }}>
          {term.pages.length > 0 ? `原书 p.${term.pages.slice(0, 3).join(", ")}` : "农机专业术语"}
        </span>
        <button
          type="button"
          onClick={() => onOpenInGlossary(term)}
          className="inline-flex cursor-pointer items-center gap-0.5 font-medium"
          style={{ color: "var(--accent-primary)" }}
        >
          术语库查看
          <ArrowRight size={12} weight="bold" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
