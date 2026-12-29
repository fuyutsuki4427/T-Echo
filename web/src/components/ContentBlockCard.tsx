import { memo, useEffect, useState } from "react";
import {
  CaretDown,
  CaretUp,
  Eye,
  Info,
  MagnifyingGlassPlus,
  MicrophoneStage,
  Play,
  RepeatOnce,
  SpeakerHigh,
  Translate,
  Warning,
} from "@phosphor-icons/react";
import type {
  ActiveHighlightTarget,
  BilingualLayout,
  ContentBlock,
  LookupTriggerMode,
  PracticeMode,
  ReadingMode,
  TermEntry,
} from "../types";
import { contentUrl } from "../lib/storage";
import { findInlineTermMatches, type CompiledTermMatcher } from "../lib/termMatcher";
import {
  buildSentenceDisplayPairs,
  getListLeadSentenceCount,
} from "../lib/sentencePairs";

interface ContentBlockCardProps {
  block: ContentBlock;
  isActive: boolean;
  isPlaying: boolean;
  isLooping: boolean;
  practiceMode?: PracticeMode;
  activeSentenceIdx: number;
  readingMode: ReadingMode;
  bilingualLayout: BilingualLayout;
  fontSize: "sm" | "md" | "lg";
  matchedTerms: TermEntry[];
  termMatcher: CompiledTermMatcher;
  activeTermId: string | null;
  activeHighlight: ActiveHighlightTarget | null;
  lookupTrigger: LookupTriggerMode;
  onPlayBlock: (block: ContentBlock, sentenceIdx?: number) => void;
  onPlayableClick: (e: React.MouseEvent, onSinglePlay: () => void) => void;
  onOpenFigure: (block: ContentBlock) => void;
  onSelectTerm: (term: TermEntry, rect: DOMRect) => void;
}

const FONT_SCALE = {
  sm: { en: "text-[15px] leading-[1.65]", zh: "text-[13.5px] leading-[1.6]" },
  md: { en: "text-[16.5px] leading-[1.7]", zh: "text-[14.5px] leading-[1.65]" },
  lg: { en: "text-[18.5px] leading-[1.72]", zh: "text-[16px] leading-[1.68]" },
};

function renderPlainSlice(
  sliceText: string,
  globalStart: number,
  highlightSpans: Array<[number, number]> | null,
  keyPrefix: string
): React.ReactNode {
  if (!sliceText) return null;
  if (!highlightSpans || highlightSpans.length === 0 || globalStart < 0) {
    return (
      <span key={keyPrefix} data-char-offset={globalStart >= 0 ? globalStart : undefined}>
        {sliceText}
      </span>
    );
  }

  const globalEnd = globalStart + sliceText.length;
  const overlapping = highlightSpans
    .map(([s, e]) => [Math.max(s, globalStart), Math.min(e, globalEnd)] as [number, number])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  if (overlapping.length === 0) {
    return (
      <span key={keyPrefix} data-char-offset={globalStart}>
        {sliceText}
      </span>
    );
  }

  const out: React.ReactNode[] = [];
  let cursor = globalStart;
  for (let i = 0; i < overlapping.length; i++) {
    const [hs, he] = overlapping[i];
    if (hs > cursor) {
      out.push(
        <span key={`${keyPrefix}-p-${i}`} data-char-offset={cursor}>
          {sliceText.slice(cursor - globalStart, hs - globalStart)}
        </span>
      );
    }
    out.push(
      <mark
        key={`${keyPrefix}-m-${i}`}
        data-vocab-mark="true"
        data-char-offset={hs}
        className="vocab-highlight"
      >
        {sliceText.slice(hs - globalStart, he - globalStart)}
      </mark>
    );
    cursor = Math.max(cursor, he);
  }
  if (cursor < globalEnd) {
    out.push(
      <span key={`${keyPrefix}-tail`} data-char-offset={cursor}>
        {sliceText.slice(cursor - globalStart)}
      </span>
    );
  }
  return out;
}

function renderTextWithTerms(
  text: string,
  termMatcher: CompiledTermMatcher,
  activeTermId: string | null,
  onSelectTerm: (term: TermEntry, rect: DOMRect) => void,
  keyPrefix: string,
  baseOffset = 0,
  highlightSpans: Array<[number, number]> | null = null
): React.ReactNode {
  const matches = findInlineTermMatches(text, termMatcher);
  if (matches.length === 0) {
    return renderPlainSlice(text, baseOffset, highlightSpans, `${keyPrefix}-plain`);
  }

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    if (m.start > cursor) {
      const seg = text.slice(cursor, m.start);
      nodes.push(
        renderPlainSlice(
          seg,
          baseOffset >= 0 ? baseOffset + cursor : -1,
          highlightSpans,
          `${keyPrefix}-g-${i}`
        )
      );
    }
    const word = text.slice(m.start, m.end);
    const termOffset = baseOffset >= 0 ? baseOffset + m.start : undefined;
    nodes.push(
      <span
        key={`${keyPrefix}-t-${i}`}
        role="button"
        tabIndex={0}
        data-term-trigger="true"
        data-char-offset={termOffset}
        data-active={activeTermId === m.term.id ? "true" : "false"}
        className="term-inline"
        onClick={(e) => {
          e.stopPropagation();
          onSelectTerm(m.term, e.currentTarget.getBoundingClientRect());
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            onSelectTerm(m.term, e.currentTarget.getBoundingClientRect());
          }
        }}
      >
        {word}
      </span>
    );
    cursor = m.end;
  }
  if (cursor < text.length) {
    nodes.push(
      renderPlainSlice(
        text.slice(cursor),
        baseOffset >= 0 ? baseOffset + cursor : -1,
        highlightSpans,
        `${keyPrefix}-tail`
      )
    );
  }
  return nodes;
}

function renderHighlightedEnglish(
  block: ContentBlock,
  isActive: boolean,
  activeSentenceIdx: number,
  termMatcher: CompiledTermMatcher,
  activeTermId: string | null,
  highlightSpans: Array<[number, number]> | null,
  onPlaySentence: (e: React.MouseEvent, idx: number) => void,
  onSelectTerm: (term: TermEntry, rect: DOMRect) => void
) {
  const sentences = block.audio?.sentences;
  if (!sentences || sentences.length === 0) {
    return (
      <span>
        {renderTextWithTerms(
          block.en,
          termMatcher,
          activeTermId,
          onSelectTerm,
          block.block_id,
          0,
          highlightSpans
        )}
      </span>
    );
  }

  const parts: React.ReactNode[] = [];
  let cursor = 0;

  for (const s of sentences) {
    if (s.char_start > cursor) {
      parts.push(
        <span key={`gap-${s.idx}`}>
          {renderTextWithTerms(
            block.en.slice(cursor, s.char_start),
            termMatcher,
            activeTermId,
            onSelectTerm,
            `gap-${s.idx}`,
            cursor,
            highlightSpans
          )}
        </span>
      );
    }
    const segText = block.en.slice(s.char_start, s.char_end);
    const isSentActive = isActive && activeSentenceIdx === s.idx;
    parts.push(
      <span
        key={`s-${s.idx}`}
        onClick={(e) => {
          e.stopPropagation();
          onPlaySentence(e, s.idx);
        }}
        className="cursor-pointer rounded px-0.5 transition-colors"
        style={{
          backgroundColor: isSentActive ? "var(--bg-sentence)" : "transparent",
          boxDecorationBreak: "clone",
          WebkitBoxDecorationBreak: "clone",
        }}
      >
        {renderTextWithTerms(
          segText,
          termMatcher,
          activeTermId,
          onSelectTerm,
          `s-${s.idx}`,
          s.char_start,
          highlightSpans
        )}
      </span>
    );
    cursor = s.char_end;
  }
  if (cursor < block.en.length) {
    parts.push(
      <span key="tail">
        {renderTextWithTerms(
          block.en.slice(cursor),
          termMatcher,
          activeTermId,
          onSelectTerm,
          "tail",
          cursor,
          highlightSpans
        )}
      </span>
    );
  }
  return parts;
}

export const ContentBlockCard = memo(function ContentBlockCard({
  block,
  isActive,
  isPlaying,
  isLooping,
  practiceMode = "off",
  activeSentenceIdx,
  readingMode,
  bilingualLayout,
  fontSize,
  matchedTerms,
  termMatcher,
  activeTermId,
  activeHighlight,
  lookupTrigger,
  onPlayBlock,
  onPlayableClick,
  onOpenFigure,
  onSelectTerm,
}: ContentBlockCardProps) {
  const [peekZh, setPeekZh] = useState(false);
  const [revealedSentences, setRevealedSentences] = useState<Record<string, boolean>>({});
  const [showNote, setShowNote] = useState(false);
  const [showLegend, setShowLegend] = useState(false);

  const lookupClass =
    lookupTrigger === "longpress" ? "lookup-text lookup-longpress" : "lookup-text";
  const getHighlightSpans = (fieldKey: string): Array<[number, number]> | null => {
    if (!activeHighlight || activeHighlight.fieldKey !== fieldKey) return null;
    return activeHighlight.spans;
  };

  useEffect(() => {
    setPeekZh(false);
    setRevealedSentences({});
  }, [readingMode, bilingualLayout]);

  const toggleSentenceReveal = (key: string) => {
    setRevealedSentences((prev) => {
      const currentlyRevealed = peekZh ? prev[key] !== false : Boolean(prev[key]);
      return { ...prev, [key]: !currentlyRevealed };
    });
  };

  const isSentenceBlurred = (key: string) => {
    if (readingMode !== "zh_mask") return false;
    const revealed = peekZh
      ? revealedSentences[key] !== false
      : Boolean(revealedSentences[key]);
    return !revealed;
  };

  const scale = FONT_SCALE[fontSize];
  const hasAudio = Boolean(block.audio);
  const showZhNormally = readingMode === "bilingual" || readingMode === "zh_mask";
  const isZhBlurred = readingMode === "zh_mask" && !peekZh;

  // Figure block
  if (block.type === "figure") {
    const hasLegend = Boolean(block.items_en && block.items_en.length > 0);
    return (
      <figure
        id={`block-${block.block_id}`}
        className="my-5 overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {block.image_path && (
          <button
            type="button"
            onClick={() => onOpenFigure(block)}
            className="group relative block w-full cursor-pointer overflow-hidden bg-black/5 text-left"
            aria-label={`放大查看插图 ${block.fig_no || ""}`}
          >
            <img
              src={contentUrl(block.image_path)}
              alt={block.en || block.fig_no || "Manual figure"}
              loading="lazy"
              className="mx-auto max-h-[360px] w-full object-contain transition-opacity group-hover:opacity-95"
            />
            <span
              className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm"
              style={{ backgroundColor: "rgba(23, 29, 25, 0.72)" }}
            >
              <MagnifyingGlassPlus size={14} aria-hidden="true" />
              点击放大
            </span>
          </button>
        )}

        <figcaption className="px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div
                data-lookup-block={block.block_id}
                data-lookup-field="en"
                onClick={(e) => onPlayableClick(e, () => {})}
                className={`text-sm font-semibold leading-snug ${lookupClass}`}
                style={{ color: "var(--ink-primary)" }}
              >
                {renderTextWithTerms(
                  block.en,
                  termMatcher,
                  activeTermId,
                  onSelectTerm,
                  `${block.block_id}-cap`,
                  0,
                  getHighlightSpans("en")
                )}
              </div>
              {showZhNormally && (
                <div
                  onClick={() => readingMode === "zh_mask" && setPeekZh((v) => !v)}
                  className={`mt-1 text-[13.5px] leading-snug ${isZhBlurred ? "zh-blurred cursor-pointer" : ""}`}
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {block.zh}
                </div>
              )}
            </div>
            <span
              className="tabular-nums shrink-0 rounded-md px-1.5 py-0.5 text-[11px]"
              style={{
                backgroundColor: "var(--bg-muted)",
                color: "var(--ink-muted)",
              }}
            >
              p.{block.source_page_en}
            </span>
          </div>

          {hasLegend && (
            <div className="mt-3 border-t pt-2.5" style={{ borderColor: "var(--border-subtle)" }}>
              <button
                type="button"
                onClick={() => setShowLegend((v) => !v)}
                className="flex min-h-[40px] w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1 text-xs font-medium"
                style={{
                  backgroundColor: "var(--bg-muted)",
                  color: "var(--ink-primary)",
                }}
              >
                <span>
                  部件编号对照表（共 {block.items_en?.length} 项）
                </span>
                {showLegend ? (
                  <CaretUp size={16} aria-hidden="true" />
                ) : (
                  <CaretDown size={16} aria-hidden="true" />
                )}
              </button>

              {showLegend && (
                <ol className="mt-2.5 grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
                  {block.items_en?.map((enItem, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg px-2.5 py-1.5"
                      style={{ backgroundColor: "var(--bg-canvas)" }}
                    >
                      <div
                        data-lookup-block={block.block_id}
                        data-lookup-field={`item:${idx}`}
                        onClick={(e) => onPlayableClick(e, () => {})}
                        className={`font-medium ${lookupClass}`}
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {renderTextWithTerms(
                          enItem,
                          termMatcher,
                          activeTermId,
                          onSelectTerm,
                          `${block.block_id}-leg-${idx}`,
                          0,
                          getHighlightSpans(`item:${idx}`)
                        )}
                      </div>
                      {readingMode !== "en_only" && block.items_zh?.[idx] && (
                        <div
                          className={`mt-0.5 ${isZhBlurred ? "zh-blurred" : ""}`}
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {block.items_zh[idx]}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </figcaption>
      </figure>
    );
  }

  // Heading block
  if (block.type === "heading") {
    const isMajor = block.level === 1;
    const isSub = block.level === 2;
    return (
      <div
        id={`block-${block.block_id}`}
        onClick={(e) => onPlayableClick(e, () => hasAudio && onPlayBlock(block))}
        className={`group relative cursor-pointer rounded-2xl border-l-4 px-3.5 py-2.5 transition-colors ${
          isMajor ? "mt-8 mb-3" : isSub ? "mt-6 mb-2" : "mt-4 mb-1.5"
        }`}
        style={{
          backgroundColor: isActive ? "var(--bg-active)" : "transparent",
          borderLeftColor: isActive
            ? "var(--border-active)"
            : isMajor
              ? "var(--accent-primary)"
              : "transparent",
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div
              data-lookup-block={block.block_id}
              data-lookup-field="en"
              className={`font-bold tracking-tight ${lookupClass} ${
                isMajor
                  ? "text-lg sm:text-xl"
                  : isSub
                    ? "text-base sm:text-[17px]"
                    : "text-[15px]"
              }`}
              style={{ color: "var(--ink-primary)" }}
            >
              {renderTextWithTerms(
                block.en,
                termMatcher,
                activeTermId,
                onSelectTerm,
                `${block.block_id}-h`,
                0,
                getHighlightSpans("en")
              )}
            </div>
            {(showZhNormally || peekZh) && (
              <div
                onClick={(e) => {
                  if (readingMode === "zh_mask") {
                    e.stopPropagation();
                    setPeekZh((v) => !v);
                  }
                }}
                className={`mt-0.5 font-medium ${isMajor ? "text-[15px]" : "text-sm"} ${
                  isZhBlurred ? "zh-blurred" : ""
                }`}
                style={{ color: isMajor ? "var(--accent-primary)" : "var(--ink-secondary)" }}
              >
                {block.zh}
              </div>
            )}
          </div>
          {hasAudio && (
            <span
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
              style={{
                backgroundColor: isActive ? "var(--accent-primary)" : "var(--bg-muted)",
                color: isActive ? "#ffffff" : "var(--ink-muted)",
              }}
            >
              {isActive && isPlaying ? (
                <SpeakerHigh size={15} weight="fill" aria-hidden="true" />
              ) : (
                <Play size={14} weight="fill" aria-hidden="true" />
              )}
            </span>
          )}
        </div>
      </div>
    );
  }

  // Paragraph, Callout, List, Quiz
  const isCallout = block.type === "callout";
  const isQuiz = block.type === "quiz";
  const isList = block.type === "list";

  return (
    <article
      id={`block-${block.block_id}`}
      onClick={(e) => onPlayableClick(e, () => hasAudio && onPlayBlock(block))}
      className={`my-2.5 rounded-2xl border px-4 py-3.5 transition-colors ${
        hasAudio ? "cursor-pointer" : ""
      }`}
      style={{
        backgroundColor: isActive
          ? "var(--bg-active)"
          : isCallout
            ? "var(--bg-callout)"
            : "var(--bg-surface)",
        borderColor: isActive
          ? "var(--border-active)"
          : isCallout
            ? "var(--border-callout)"
            : "var(--border-subtle)",
        borderLeftWidth: isActive || isCallout ? "4px" : "1px",
      }}
    >
      {/* Top meta row */}
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {isCallout && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase"
              style={{
                backgroundColor: "var(--accent-amber-bg)",
                color: "var(--accent-amber)",
              }}
            >
              <Warning size={13} weight="fill" aria-hidden="true" />
              {block.callout_kind || "NOTE"}
            </span>
          )}
          {isQuiz && (
            <span
              className="tabular-nums inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent-primary)",
              }}
            >
              Quiz #{block.quiz_number}
            </span>
          )}
          {isActive && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              <SpeakerHigh size={12} weight="fill" aria-hidden="true" />
              {isPlaying ? "正在朗读" : "已暂停"}
            </span>
          )}
          {isLooping && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{
                backgroundColor: "var(--accent-amber-bg)",
                color: "var(--accent-amber)",
              }}
            >
              <RepeatOnce size={12} weight="bold" aria-hidden="true" />
              单段循环
            </span>
          )}
          {block.editorial_note && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowNote((v) => !v);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: "var(--accent-amber-bg)",
                color: "var(--accent-amber)",
              }}
            >
              <Info size={12} weight="bold" aria-hidden="true" />
              译文精校
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {readingMode === "en_only" && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPeekZh((v) => !v);
                setRevealedSentences({});
              }}
              aria-label="查看或隐藏本段中文参考"
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-medium"
              style={{
                backgroundColor: peekZh ? "var(--accent-soft)" : "var(--bg-muted)",
                color: peekZh ? "var(--accent-primary)" : "var(--ink-secondary)",
              }}
            >
              <Translate size={14} aria-hidden="true" />
              {peekZh ? "隐藏" : "译"}
            </button>
          )}
          {readingMode === "zh_mask" && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPeekZh((v) => !v);
                setRevealedSentences({});
              }}
              aria-label="显示或遮罩本段中文"
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-medium"
              style={{
                backgroundColor: peekZh ? "var(--accent-soft)" : "var(--bg-muted)",
                color: peekZh ? "var(--accent-primary)" : "var(--ink-secondary)",
              }}
            >
              <Eye size={14} aria-hidden="true" />
              {peekZh ? "遮罩" : "看译"}
            </button>
          )}
          <span
            className="tabular-nums text-[11px]"
            style={{ color: "var(--ink-muted)" }}
          >
            p.{block.source_page_en}
          </span>
        </div>
      </div>

      {/* English & Chinese body */}
      {isList ? (
        (() => {
          const sentOffset = getListLeadSentenceCount(block);
          const firstItemEn = block.items_en?.[0]?.trim() || "";
          const firstItemZh = block.items_zh?.[0]?.trim() || "";
          const leadDuplicatesItems =
            (firstItemEn.length >= 8 && (block.en || "").includes(firstItemEn)) ||
            (firstItemZh.length >= 6 && (block.zh || "").includes(firstItemZh));
          const leadSentences =
            bilingualLayout === "sentence" &&
            !leadDuplicatesItems &&
            block.en &&
            sentOffset > 0 &&
            sentOffset <= 4 &&
            block.audio?.sentences
              ? block.audio.sentences.slice(0, sentOffset)
              : null;
          const leadResult = leadSentences
            ? buildSentenceDisplayPairs(block, leadSentences)
            : null;

          return (
            <div className={scale.en} style={{ color: "var(--ink-primary)" }}>
              {leadResult && leadResult.pairs.length > 0 ? (
                <div className="mb-2.5 space-y-1">
                  {leadResult.pairs.map((pair) => {
                    const isPairActive =
                      isActive && pair.sentenceIndices.includes(activeSentenceIdx);
                    const isRowBlurred = isSentenceBlurred(pair.key);
                    return (
                      <div
                        key={pair.key}
                        id={`sent-${block.block_id}-${pair.playIdx}`}
                        data-sentence-pair="true"
                        data-active={isPairActive ? "true" : "false"}
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayableClick(e, () => hasAudio && onPlayBlock(block, pair.playIdx));
                        }}
                        className="-mx-2 cursor-pointer rounded-xl border-l-[3px] px-2.5 py-1.5 transition-colors"
                        style={{
                          backgroundColor: isPairActive ? "var(--bg-sentence)" : "transparent",
                          borderLeftColor: isPairActive
                            ? "var(--accent-primary)"
                            : "transparent",
                        }}
                      >
                        <p
                          data-lookup-block={block.block_id}
                          data-lookup-field="en"
                          className={`font-medium ${lookupClass}`}
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {renderTextWithTerms(
                            pair.en,
                            termMatcher,
                            activeTermId,
                            onSelectTerm,
                            `${block.block_id}-lead-sp-${pair.playIdx}`,
                            pair.charStart,
                            getHighlightSpans("en")
                          )}
                        </p>
                        {(showZhNormally || peekZh) && pair.zh && (
                          <p
                            onClick={(e) => {
                              if (readingMode === "zh_mask") {
                                e.stopPropagation();
                                toggleSentenceReveal(pair.key);
                              }
                            }}
                            className={`mt-1 ${scale.zh} ${
                              isRowBlurred ? "zh-blurred cursor-pointer" : readingMode === "zh_mask" ? "cursor-pointer" : ""
                            }`}
                            style={{
                              color: isPairActive
                                ? "var(--ink-primary)"
                                : "var(--ink-secondary)",
                            }}
                          >
                            {pair.zh}
                          </p>
                        )}
                      </div>
                    );
                  })}
                  {(showZhNormally || peekZh) && leadResult.fallbackBlockZh && (
                    <p
                      onClick={(e) => {
                        if (readingMode === "zh_mask") {
                          e.stopPropagation();
                          setPeekZh((v) => !v);
                        }
                      }}
                      className={`mt-1.5 border-t pt-1.5 ${scale.zh} ${
                        isZhBlurred ? "zh-blurred cursor-pointer" : ""
                      }`}
                      style={{
                        borderColor: "var(--border-subtle)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      {leadResult.fallbackBlockZh}
                    </p>
                  )}
                </div>
              ) : (
                block.en && (
                  <p
                    data-lookup-block={block.block_id}
                    data-lookup-field="en"
                    className={`mb-2 font-medium ${lookupClass}`}
                  >
                    {renderTextWithTerms(
                      block.en,
                      termMatcher,
                      activeTermId,
                      onSelectTerm,
                      `${block.block_id}-lead`,
                      0,
                      getHighlightSpans("en")
                    )}
                  </p>
                )
              )}
              <ul className="space-y-1.5 pl-4">
                {(block.items_en || []).map((item, idx) => {
                  const sIdx = idx + sentOffset;
                  const itemKey = `${block.block_id}-li-${sIdx}`;
                  const isItemActive = isActive && activeSentenceIdx === sIdx;
                  const isItemBlurred =
                    readingMode === "zh_mask" &&
                    (bilingualLayout === "sentence"
                      ? isSentenceBlurred(itemKey)
                      : !peekZh);
                  return (
                    <li
                      key={idx}
                      id={`sent-${block.block_id}-${sIdx}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayableClick(e, () => hasAudio && onPlayBlock(block, sIdx));
                      }}
                      className="list-disc rounded px-1 py-0.5 transition-colors"
                      style={{
                        backgroundColor: isItemActive ? "var(--bg-sentence)" : "transparent",
                      }}
                    >
                      <span
                        data-lookup-block={block.block_id}
                        data-lookup-field={`item:${idx}`}
                        className={lookupClass}
                      >
                        {renderTextWithTerms(
                          item,
                          termMatcher,
                          activeTermId,
                          onSelectTerm,
                          `${block.block_id}-li-${idx}`,
                          0,
                          getHighlightSpans(`item:${idx}`)
                        )}
                      </span>
                      {(showZhNormally || peekZh) && block.items_zh?.[idx] && (
                        <div
                          onClick={(e) => {
                            if (readingMode === "zh_mask") {
                              e.stopPropagation();
                              if (bilingualLayout === "sentence") {
                                toggleSentenceReveal(itemKey);
                              } else {
                                setPeekZh((v) => !v);
                              }
                            }
                          }}
                          className={`mt-0.5 ${scale.zh} ${
                            isItemBlurred
                              ? "zh-blurred cursor-pointer"
                              : readingMode === "zh_mask"
                                ? "cursor-pointer"
                                : ""
                          }`}
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {block.items_zh[idx]}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })()
      ) : bilingualLayout === "sentence" &&
        block.audio?.sentences &&
        block.audio.sentences.length > 0 ? (
        (() => {
          const { pairs, fallbackBlockZh } = buildSentenceDisplayPairs(block);
          return (
            <div>
              <div className="space-y-1">
                {pairs.map((pair, idx) => {
                  const isPairActive =
                    isActive && pair.sentenceIndices.includes(activeSentenceIdx);
                  const nextPair = pairs[idx + 1];
                  const isNextActive =
                    nextPair != null &&
                    isActive &&
                    nextPair.sentenceIndices.includes(activeSentenceIdx);
                  const isRowBlurred = isSentenceBlurred(pair.key);
                  return (
                    <div key={pair.key}>
                      <div
                        id={`sent-${block.block_id}-${pair.playIdx}`}
                        data-sentence-pair="true"
                        data-active={isPairActive ? "true" : "false"}
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayableClick(e, () => hasAudio && onPlayBlock(block, pair.playIdx));
                        }}
                        className="-mx-2 cursor-pointer rounded-xl border-l-[3px] px-2.5 py-2 transition-colors"
                        style={{
                          backgroundColor: isPairActive ? "var(--bg-sentence)" : "transparent",
                          borderLeftColor: isPairActive
                            ? "var(--accent-primary)"
                            : "transparent",
                        }}
                      >
                        {isPairActive &&
                          (practiceMode === "sentence_loop" || practiceMode === "shadow") && (
                            <div className="mb-1 flex items-center gap-1">
                              <span
                                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                style={{
                                  backgroundColor:
                                    practiceMode === "shadow"
                                      ? "var(--accent-soft)"
                                      : "var(--accent-amber-bg)",
                                  color:
                                    practiceMode === "shadow"
                                      ? "var(--accent-primary)"
                                      : "var(--accent-amber)",
                                }}
                              >
                                {practiceMode === "shadow" ? (
                                  <MicrophoneStage size={11} weight="fill" aria-hidden="true" />
                                ) : (
                                  <RepeatOnce size={11} weight="bold" aria-hidden="true" />
                                )}
                                {practiceMode === "shadow" ? "跟读练习" : "单句循环"}
                              </span>
                            </div>
                          )}
                        <p
                          data-lookup-block={block.block_id}
                          data-lookup-field="en"
                          className={`${scale.en} ${lookupClass}`}
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {renderTextWithTerms(
                            pair.en,
                            termMatcher,
                            activeTermId,
                            onSelectTerm,
                            `${block.block_id}-sp-${pair.playIdx}`,
                            pair.charStart,
                            getHighlightSpans("en")
                          )}
                        </p>
                        {(showZhNormally || peekZh) && pair.zh && (
                          <p
                            onClick={(e) => {
                              if (readingMode === "zh_mask") {
                                e.stopPropagation();
                                toggleSentenceReveal(pair.key);
                              }
                            }}
                            className={`mt-1 ${scale.zh} ${
                              isRowBlurred
                                ? "zh-blurred cursor-pointer"
                                : readingMode === "zh_mask"
                                  ? "cursor-pointer"
                                  : ""
                            }`}
                            style={{
                              color: isPairActive
                                ? "var(--ink-primary)"
                                : "var(--ink-secondary)",
                              opacity: isPairActive ? 0.88 : 1,
                            }}
                          >
                            {pair.zh}
                          </p>
                        )}
                      </div>
                      {idx < pairs.length - 1 && (
                        <div
                          aria-hidden="true"
                          className="mx-1 my-1 h-px transition-opacity"
                          style={{
                            backgroundColor: "var(--border-subtle)",
                            opacity: isPairActive || isNextActive ? 0 : 0.7,
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {(showZhNormally || peekZh) && fallbackBlockZh && (
                <p
                  onClick={(e) => {
                    if (readingMode === "zh_mask") {
                      e.stopPropagation();
                      setPeekZh((v) => !v);
                    }
                  }}
                  className={`mt-2.5 border-t pt-2.5 ${scale.zh} ${
                    isZhBlurred ? "zh-blurred cursor-pointer" : ""
                  }`}
                  style={{
                    borderColor: "var(--border-subtle)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  {fallbackBlockZh}
                </p>
              )}
            </div>
          );
        })()
      ) : (
        <>
          <p
            data-lookup-block={block.block_id}
            data-lookup-field="en"
            className={`${scale.en} ${lookupClass}`}
            style={{ color: "var(--ink-primary)" }}
          >
            {renderHighlightedEnglish(
              block,
              isActive,
              activeSentenceIdx,
              termMatcher,
              activeTermId,
              getHighlightSpans("en"),
              (e, sIdx) => onPlayableClick(e, () => onPlayBlock(block, sIdx)),
              onSelectTerm
            )}
          </p>

          {(showZhNormally || peekZh) && block.zh && (
            <p
              onClick={(e) => {
                if (readingMode === "zh_mask") {
                  e.stopPropagation();
                  setPeekZh((v) => !v);
                }
              }}
              className={`mt-2.5 border-t pt-2.5 ${scale.zh} ${
                isZhBlurred ? "zh-blurred cursor-pointer" : ""
              }`}
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--ink-secondary)",
              }}
            >
              {block.zh}
            </p>
          )}
        </>
      )}

      {/* Optional editorial note */}
      {showNote && block.editorial_note && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-2.5 rounded-xl px-3 py-2 text-xs leading-relaxed"
          style={{
            backgroundColor: "var(--accent-amber-bg)",
            color: "var(--ink-primary)",
          }}
        >
          <span className="font-semibold" style={{ color: "var(--accent-amber)" }}>
            精校说明：
          </span>
          {block.editorial_note}
        </div>
      )}

      {/* Matched technical terms chips */}
      {matchedTerms.length > 0 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-2.5 flex flex-wrap gap-1.5"
        >
          {matchedTerms.slice(0, 5).map((term) => (
            <button
              key={term.id}
              type="button"
              data-term-trigger="true"
              onClick={(e) => onSelectTerm(term, e.currentTarget.getBoundingClientRect())}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition-colors"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
                color: "var(--ink-secondary)",
              }}
            >
              <span className="font-medium" style={{ color: "var(--accent-primary)" }}>
                {term.en}
              </span>
              {readingMode !== "en_only" && !isZhBlurred && (
                <span>· {term.zh}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </article>
  );
});
