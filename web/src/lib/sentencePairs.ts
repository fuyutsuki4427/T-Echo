import type { ContentBlock, SentenceTiming } from "../types";

export interface SentenceDisplayPair {
  key: string;
  /** Audio sentence index to start playing when this row is tapped */
  playIdx: number;
  /** All audio sentence indices grouped visually into this display row */
  sentenceIndices: number[];
  /** Character offset of `en` within `block.en` (or -1 if synthesized fallback) */
  charStart: number;
  /** English display text sliced from block.en (or fallback sentence text) */
  en: string;
  /** Corresponding Chinese translation for this spoken sentence, if available */
  zh: string | null;
}

export interface SentenceDisplayResult {
  pairs: SentenceDisplayPair[];
  /** Shown below all sentences only if individual pairs could not be matched 1-to-1 */
  fallbackBlockZh: string | null;
}

const BARE_NUMBER_RE = /^\d+\.$/;
const ZH_SENTENCE_RE = /[^。！？]+[。！？]+(?:[”’）】》"')\]]+)?|[^。！？]+$/g;

export function isBareNumberSentence(text: string): boolean {
  return BARE_NUMBER_RE.test(text.trim());
}

export function splitZhSentences(text: string): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const matches = cleaned.match(ZH_SENTENCE_RE) || [];
  return matches.map((s) => s.trim()).filter(Boolean);
}

function sliceSentenceText(
  en: string,
  first: SentenceTiming,
  last: SentenceTiming
): { text: string; charStart: number } {
  if (
    first.char_start >= 0 &&
    last.char_end >= first.char_start &&
    last.char_end <= en.length
  ) {
    const raw = en.slice(first.char_start, last.char_end);
    const trimmed = raw.trim();
    if (trimmed) {
      const leadTrim = raw.length - raw.trimStart().length;
      return { text: trimmed, charStart: first.char_start + leadTrim };
    }
  }
  return {
    text: first.idx === last.idx ? first.text : `${first.text} ${last.text}`,
    charStart: -1,
  };
}

/**
 * Group timed audio sentences into clean beginner-friendly EN/ZH display pairs.
 * - Merges bare numbering markers (e.g. quiz "1.") with the following spoken sentence
 *   while preserving `playIdx = 0` so audio still starts with "Question 1." smoothly.
 * - Prefers curated per-sentence `zh` from chapter JSON; falls back cleanly to exact
 *   punctuation split or block-level Chinese if an unaligned chapter is loaded.
 */
export function buildSentenceDisplayPairs(
  block: ContentBlock,
  subsetSentences?: SentenceTiming[]
): SentenceDisplayResult {
  const sentences = subsetSentences ?? block.audio?.sentences;
  if (!sentences || sentences.length === 0) {
    return {
      pairs: [],
      fallbackBlockZh: block.zh?.trim() ? block.zh.trim() : null,
    };
  }

  const groups: SentenceTiming[][] = [];
  let i = 0;
  while (i < sentences.length) {
    const cur = sentences[i];
    if (isBareNumberSentence(cur.text) && i + 1 < sentences.length) {
      groups.push([cur, sentences[i + 1]]);
      i += 2;
    } else {
      groups.push([cur]);
      i += 1;
    }
  }

  const rawPairs: SentenceDisplayPair[] = groups.map((grp) => {
    const first = grp[0];
    const last = grp[grp.length - 1];
    const sliced = sliceSentenceText(block.en, first, last);
    const zhParts = grp
      .map((s) => (typeof s.zh === "string" ? s.zh.trim() : ""))
      .filter(Boolean);
    return {
      key: `${block.block_id}-p-${first.idx}`,
      playIdx: first.idx,
      sentenceIndices: grp.map((s) => s.idx),
      charStart: sliced.charStart,
      en: sliced.text,
      zh: zhParts.length > 0 ? zhParts.join(" ") : null,
    };
  });

  // If every pair already has curated sentence-level zh, we are done
  if (rawPairs.every((p) => p.zh !== null)) {
    return { pairs: rawPairs, fallbackBlockZh: null };
  }

  // If none had curated zh, try exact 1-to-1 split of block.zh
  const blockZh = (block.zh || "").trim();
  if (blockZh && rawPairs.every((p) => p.zh === null)) {
    if (rawPairs.length === 1) {
      rawPairs[0].zh = blockZh;
      return { pairs: rawPairs, fallbackBlockZh: null };
    }
    const splitZh = splitZhSentences(blockZh);
    if (splitZh.length === rawPairs.length) {
      for (let k = 0; k < rawPairs.length; k++) {
        rawPairs[k].zh = splitZh[k];
      }
      return { pairs: rawPairs, fallbackBlockZh: null };
    }
  }

  // Partial or mismatched alignment: preserve block-level zh as fallback so no translation is lost
  const hasAnyMissing = rawPairs.some((p) => p.zh === null);
  return {
    pairs: rawPairs,
    fallbackBlockZh: hasAnyMissing && blockZh ? blockZh : null,
  };
}

/**
 * Compute how many leading audio sentences precede `items_en` in a list block.
 */
export function getListLeadSentenceCount(block: ContentBlock): number {
  const sentences = block.audio?.sentences;
  const itemsEn = block.items_en || [];
  if (!sentences || sentences.length === 0) {
    return block.en ? 1 : 0;
  }
  if (itemsEn.length > 0 && sentences.length >= itemsEn.length) {
    const offset = sentences.length - itemsEn.length;
    const tailMatches = itemsEn.every(
      (item, idx) => sentences[offset + idx].text.trim() === item.trim()
    );
    if (tailMatches) return offset;
  }
  return block.en ? 1 : 0;
}

export interface SentencePlaybackUnit {
  unitId: string;
  blockId: string;
  sectionId: string;
  /** Audio sentence index to start playing (matches SentenceDisplayPair.playIdx) */
  playIdx: number;
  /** All audio sentence indices belonging to this logical unit */
  sentenceIndices: number[];
  startMs: number;
  endMs: number;
  /** Stable DOM element id for sentence-level auto-follow */
  domId: string;
}

/**
 * Build logical playable sentence units for a block, aligned with what the UI renders
 * (merges bare numbering like "1." with the following sentence, and preserves list leads/items).
 */
export function buildBlockSentenceUnits(block: ContentBlock): SentencePlaybackUnit[] {
  const audio = block.audio;
  if (!audio || !audio.sentences || audio.sentences.length === 0) {
    return [];
  }

  const sentences = audio.sentences;
  const byIdx = new Map<number, SentenceTiming>();
  for (const s of sentences) byIdx.set(s.idx, s);

  const units: SentencePlaybackUnit[] = [];

  const pushGroup = (playIdx: number, indices: number[]) => {
    const first = byIdx.get(indices[0]);
    const last = byIdx.get(indices[indices.length - 1]);
    if (!first || !last) return;
    units.push({
      unitId: `${block.block_id}:${playIdx}`,
      blockId: block.block_id,
      sectionId: audio.section_id,
      playIdx,
      sentenceIndices: indices,
      startMs: first.start_ms,
      endMs: last.end_ms,
      domId: `sent-${block.block_id}-${playIdx}`,
    });
  };

  if (block.type === "list" && block.items_en && block.items_en.length > 0) {
    const leadCount = getListLeadSentenceCount(block);
    if (leadCount > 0) {
      const leadPairs = buildSentenceDisplayPairs(block, sentences.slice(0, leadCount)).pairs;
      for (const pair of leadPairs) {
        pushGroup(pair.playIdx, pair.sentenceIndices);
      }
    }
    for (let i = leadCount; i < sentences.length; i++) {
      const s = sentences[i];
      pushGroup(s.idx, [s.idx]);
    }
    return units;
  }

  const { pairs } = buildSentenceDisplayPairs(block);
  for (const pair of pairs) {
    pushGroup(pair.playIdx, pair.sentenceIndices);
  }
  return units;
}

export function buildChapterSentenceTimeline(blocks: ContentBlock[]): SentencePlaybackUnit[] {
  const timeline: SentencePlaybackUnit[] = [];
  for (const b of blocks) {
    if (!b.audio?.sentences?.length) continue;
    timeline.push(...buildBlockSentenceUnits(b));
  }
  return timeline;
}
