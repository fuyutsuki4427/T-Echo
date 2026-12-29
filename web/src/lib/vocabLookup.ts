import type {
  LookupTarget,
  PhraseOccurrence,
  VocabData,
  VocabEntry,
} from "../types";
import { findInlineTermMatches, type CompiledTermMatcher } from "./termMatcher";

const WORD_TOKEN_RE = /[A-Za-z]+(?:[-'][A-Za-z]+)*/g;

const CLIENT_IRREGULAR: Record<string, string> = {
  am: "be",
  is: "be",
  are: "be",
  was: "be",
  were: "be",
  been: "be",
  being: "be",
  has: "have",
  had: "have",
  having: "have",
  does: "do",
  did: "do",
  done: "do",
  bled: "bleed",
  ran: "run",
  running: "run",
  went: "go",
  gone: "go",
  made: "make",
  took: "take",
  taken: "take",
  drove: "drive",
  driven: "drive",
  broke: "break",
  broken: "break",
  held: "hold",
  kept: "keep",
  fell: "fall",
  fallen: "fall",
  saw: "see",
  seen: "see",
  wore: "wear",
  worn: "wear",
  feet: "foot",
  halves: "half",
  better: "good",
  best: "good",
  worse: "bad",
  worst: "bad",
};

export interface VocabIndex {
  byId: Map<string, VocabEntry>;
  wordBySurface: Map<string, VocabEntry>;
  phraseSpans: Record<string, Record<string, PhraseOccurrence[]>>;
}

export function buildVocabIndex(vocab: VocabData | null): VocabIndex {
  const byId = new Map<string, VocabEntry>();
  const wordBySurface = new Map<string, VocabEntry>();
  if (!vocab) {
    return { byId, wordBySurface, phraseSpans: {} };
  }

  for (const entry of vocab.entries || []) {
    byId.set(entry.id, entry);
    if (entry.kind === "word") {
      const base = entry.en.toLowerCase();
      if (!wordBySurface.has(base)) wordBySurface.set(base, entry);
      for (const form of entry.forms || []) {
        const key = form.toLowerCase();
        if (!wordBySurface.has(key)) wordBySurface.set(key, entry);
      }
    }
  }

  return {
    byId,
    wordBySurface,
    phraseSpans: vocab.phrase_spans || {},
  };
}

function candidateStems(word: string): string[] {
  const out: string[] = [];
  if (word.endsWith("'s")) out.push(word.slice(0, -2));
  const rules: Array<[string, string[]]> = [
    ["ies", ["y"]],
    ["ied", ["y"]],
    ["ves", ["f", "fe"]],
    ["ier", ["y"]],
    ["iest", ["y"]],
    ["s", [""]],
    ["es", [""]],
    ["ed", ["", "e"]],
    ["ing", ["", "e"]],
    ["er", ["", "e"]],
    ["est", ["", "e"]],
  ];
  for (const [ending, replacements] of rules) {
    if (word.endsWith(ending) && word.length > ending.length + 1) {
      const base = word.slice(0, -ending.length);
      for (const r of replacements) out.push(base + r);
      if (
        (ending === "ed" || ending === "ing" || ending === "er" || ending === "est") &&
        /([^aeiou])\1$/.test(base)
      ) {
        out.push(base.slice(0, -1));
      }
    }
  }
  return out;
}

export function lookupWordInIndex(
  rawWord: string,
  index: VocabIndex
): VocabEntry | null {
  const clean = rawWord.toLowerCase().trim();
  if (!clean) return null;
  const direct = index.wordBySurface.get(clean);
  if (direct) return direct;

  const irr = CLIENT_IRREGULAR[clean];
  if (irr) {
    const hit = index.wordBySurface.get(irr);
    if (hit) return hit;
  }

  for (const stem of candidateStems(clean)) {
    const hit = index.wordBySurface.get(stem);
    if (hit) return hit;
  }

  return null;
}

function findWordTokenAtOffset(
  text: string,
  offset: number
): { start: number; end: number; surface: string } | null {
  WORD_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = WORD_TOKEN_RE.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (offset >= start && offset <= end) {
      return { start, end, surface: m[0] };
    }
    if (start > offset) break;
  }
  return null;
}

export interface ResolvedLookup {
  target: LookupTarget;
  highlightSpans: Array<[number, number]>;
}

/**
 * Resolve a character offset inside an English block field to:
 * 1) Existing inline technical term (highest priority — zero conflict with terms!)
 * 2) Pre-annotated contiguous or split phrase occurrence (never forcibly split phrases!)
 * 3) Individual vocabulary word (with lemmatization & hyphen component fallback)
 */
export function resolveLookupAtOffset(params: {
  blockId: string;
  fieldKey: string;
  text: string;
  charOffset: number;
  vocabIndex: VocabIndex;
  termMatcher: CompiledTermMatcher;
}): ResolvedLookup | null {
  const { blockId, fieldKey, text, charOffset, vocabIndex, termMatcher } = params;
  if (!text || charOffset < 0 || charOffset > text.length) return null;

  // 1. Existing inline term takes strict priority so there is never any conflict with terms
  const termMatches = findInlineTermMatches(text, termMatcher);
  for (const tm of termMatches) {
    if (charOffset >= tm.start && charOffset <= tm.end) {
      return {
        target: { kind: "term", term: tm.term },
        highlightSpans: [[tm.start, tm.end]],
      };
    }
  }

  // Locate the word token under the pointer (used both for word lookup & phrase fallback)
  const wordToken = findWordTokenAtOffset(text, charOffset);

  // 2. Pre-annotated phrase spans (supports contiguous phrases & split phrasal verbs)
  const occurrences = vocabIndex.phraseSpans[blockId]?.[fieldKey];
  if (occurrences && occurrences.length > 0) {
    for (const occ of occurrences) {
      const hitSpan = occ.spans.some(
        ([s, e]) => charOffset >= s && charOffset <= e
      );
      if (!hitSpan) continue;
      const phraseEntry = vocabIndex.byId.get(occ.entry_id);
      if (!phraseEntry) continue;

      const surfaceText = occ.spans
        .map(([s, e]) => text.slice(s, e))
        .join(" ... ");

      let fallbackWord: { entry: VocabEntry; surfaceText: string } | undefined;
      if (wordToken) {
        const wEntry = lookupWordInIndex(wordToken.surface, vocabIndex);
        if (wEntry && wEntry.en.toLowerCase() !== phraseEntry.en.toLowerCase()) {
          fallbackWord = {
            entry: wEntry,
            surfaceText: wordToken.surface,
          };
        }
      }

      return {
        target: {
          kind: "vocab",
          entry: phraseEntry,
          surfaceText,
          fallbackWord,
        },
        highlightSpans: occ.spans,
      };
    }
  }

  // 3. Single word lookup
  if (!wordToken) return null;

  const directWord = lookupWordInIndex(wordToken.surface, vocabIndex);
  if (directWord) {
    return {
      target: {
        kind: "vocab",
        entry: directWord,
        surfaceText: wordToken.surface,
      },
      highlightSpans: [[wordToken.start, wordToken.end]],
    };
  }

  // Hyphenated word fallback: resolve the specific sub-word clicked
  if (wordToken.surface.includes("-")) {
    const relOffset = charOffset - wordToken.start;
    let cursor = 0;
    for (const part of wordToken.surface.split("-")) {
      const partStart = cursor;
      const partEnd = cursor + part.length;
      if (relOffset >= partStart && relOffset <= partEnd) {
        const subEntry = lookupWordInIndex(part, vocabIndex);
        if (subEntry) {
          return {
            target: {
              kind: "vocab",
              entry: subEntry,
              surfaceText: part,
            },
            highlightSpans: [
              [wordToken.start + partStart, wordToken.start + partEnd],
            ],
          };
        }
        break;
      }
      cursor = partEnd + 1;
    }
  }

  return null;
}

export interface PointCaretHit {
  blockId: string;
  fieldKey: string;
  charOffset: number;
  rect: DOMRect;
  hitTermEl: HTMLElement | null;
}

interface CaretPositionLike {
  offsetNode: Node;
  offset: number;
}

/**
 * Resolve screen coordinates (clientX, clientY) inside a rendered English field
 * into an exact character offset inside `block.en` / `block.items_en[idx]`
 * plus a tight anchor DOMRect for the hovered word.
 */
export function resolveCaretHitAtPoint(
  clientX: number,
  clientY: number
): PointCaretHit | null {
  if (typeof document === "undefined") return null;

  const elAtPoint = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
  if (!elAtPoint) return null;

  // Never hijack clicks inside interactive controls/buttons (except inline terms)
  if (
    elAtPoint.closest("button, a, input, select, textarea") &&
    !elAtPoint.closest("[data-term-trigger='true']")
  ) {
    return null;
  }

  const fieldRoot = elAtPoint.closest<HTMLElement>("[data-lookup-block][data-lookup-field]");
  if (!fieldRoot) return null;

  const blockId = fieldRoot.dataset.lookupBlock;
  const fieldKey = fieldRoot.dataset.lookupField;
  if (!blockId || !fieldKey) return null;

  const hitTermEl = elAtPoint.closest<HTMLElement>("[data-term-trigger='true']");

  let node: Node | null = null;
  let localOffset = 0;

  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => CaretPositionLike | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };

  if (typeof doc.caretRangeFromPoint === "function") {
    const range = doc.caretRangeFromPoint(clientX, clientY);
    if (range) {
      node = range.startContainer;
      localOffset = range.startOffset;
    }
  } else if (typeof doc.caretPositionFromPoint === "function") {
    const pos = doc.caretPositionFromPoint(clientX, clientY);
    if (pos) {
      node = pos.offsetNode;
      localOffset = pos.offset;
    }
  }

  if (!node || !fieldRoot.contains(node)) {
    return null;
  }

  // If browser returned an element node, descend into child text node if possible
  if (node.nodeType === Node.ELEMENT_NODE) {
    const child = node.childNodes[localOffset] || node.childNodes[localOffset - 1];
    if (child && child.nodeType === Node.TEXT_NODE) {
      node = child;
      localOffset = 0;
    } else {
      return null;
    }
  }

  if (node.nodeType !== Node.TEXT_NODE) return null;
  const parentEl = node.parentElement;
  const chunkEl = parentEl?.closest<HTMLElement>("[data-char-offset]");
  if (!chunkEl || !fieldRoot.contains(chunkEl)) return null;

  const baseOffset = Number(chunkEl.dataset.charOffset);
  if (!Number.isFinite(baseOffset) || baseOffset < 0) return null;

  // Compute exact offset within chunkEl if there are multiple sibling text nodes
  let prefixLen = 0;
  const walker = document.createTreeWalker(chunkEl, NodeFilter.SHOW_TEXT);
  let cur: Node | null = walker.nextNode();
  while (cur && cur !== node) {
    prefixLen += cur.textContent?.length ?? 0;
    cur = walker.nextNode();
  }

  const textVal = node.textContent || "";
  const clampedLocal = Math.max(0, Math.min(localOffset, textVal.length));
  const charOffset = baseOffset + prefixLen + clampedLocal;

  // Measure a tight bounding rect around the tapped character/word
  let rect: DOMRect;
  try {
    const r = document.createRange();
    const a = Math.max(0, Math.min(clampedLocal, Math.max(0, textVal.length - 1)));
    const b = Math.min(textVal.length, a + 1);
    r.setStart(node, a);
    r.setEnd(node, b);
    const measured = r.getBoundingClientRect();
    rect =
      measured.width > 0 || measured.height > 0
        ? measured
        : new DOMRect(clientX - 12, clientY - 10, 24, 20);
  } catch {
    rect = new DOMRect(clientX - 12, clientY - 10, 24, 20);
  }

  return {
    blockId,
    fieldKey,
    charOffset,
    rect,
    hitTermEl,
  };
}
