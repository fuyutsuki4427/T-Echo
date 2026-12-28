import type { TermEntry } from "../types";

export interface InlineTermMatch {
  start: number;
  end: number;
  term: TermEntry;
}

export interface CompiledTermMatcher {
  regex: RegExp | null;
  patternToTerm: Map<string, TermEntry>;
}

// Generic single words that appear in the raw book index but should NOT be underlined in prose
const INLINE_STOPWORDS = new Set([
  "types",
  "type",
  "operation",
  "operations",
  "independent",
  "stopping",
  "driving",
  "controls",
  "control",
  "transfer",
  "liquid",
  "synchronized",
  "motor",
  "brace",
  "gauges",
  "gauge",
  "instruments",
  "instrument",
  "use",
  "system",
  "systems",
  "safety",
  "heat",
  "air",
  "oil",
  "fuel",
  "speed",
  "power",
  "gear",
  "gears",
  "lever",
  "levers",
  "switch",
  "switches",
  "light",
  "lights",
  "pedal",
  "pedals",
  "valve",
  "valves",
  "engine",
  "tractor",
  "tractors",
  "implement",
  "implements",
]);

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizePhraseKey(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Compile an efficient longest-first matcher for inline dashed-underlined terminology.
 * Prioritizes curated terms (with editorial notes & aliases) plus clean technical phrases
 * belonging to the active chapter.
 */
export function compileTermMatcher(
  terms: TermEntry[],
  chapterId: string
): CompiledTermMatcher {
  const candidates: Array<{ phrase: string; term: TermEntry; priority: number }> = [];
  const seenPhrase = new Set<string>();

  const addPhrase = (raw: string, term: TermEntry, priority: number) => {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (clean.length < 3) return;
    // Skip inverted index headings like "Coupler, PTO" or parentheticals in raw index entries
    if (clean.includes(",") || clean.includes("(") || clean.includes(")")) return;
    const key = normalizePhraseKey(clean);
    if (INLINE_STOPWORDS.has(key)) return;
    if (seenPhrase.has(key)) return;
    seenPhrase.add(key);
    candidates.push({ phrase: clean, term, priority });
  };

  // Pass 1: Curated terms with notes (highest priority)
  for (const term of terms) {
    if (!term.note) continue;
    addPhrase(term.en, term, 2);
    for (const alias of term.aliases || []) {
      addPhrase(alias, term, 2);
    }
  }

  // Pass 2: Other clean terms from the active chapter
  for (const term of terms) {
    if (term.note) continue;
    if (!term.chapter_ids?.includes(chapterId)) continue;
    // Skip sentence-like index headings ("Driving the tractor", "Starting the tractor")
    if (/\bthe\b/i.test(term.en)) continue;
    addPhrase(term.en, term, 1);
    for (const alias of term.aliases || []) {
      addPhrase(alias, term, 1);
    }
  }

  // Sort longest phrase first so multi-word technical terms match before shorter fragments
  candidates.sort((a, b) => {
    if (b.phrase.length !== a.phrase.length) return b.phrase.length - a.phrase.length;
    return b.priority - a.priority;
  });

  if (candidates.length === 0) {
    return { regex: null, patternToTerm: new Map() };
  }

  const patternToTerm = new Map<string, TermEntry>();
  const regexParts: string[] = [];

  for (const c of candidates) {
    const key = normalizePhraseKey(c.phrase);
    patternToTerm.set(key, c.term);

    // Allow flexible whitespace/hyphen matching between words and optional trailing plural 's'
    const words = c.phrase.split(/[\s-]+/).map(escapeRegex);
    let pat = words.join("[\\s-]+");
    // Allow optional simple plural for non-acronym endings >= 4 chars that don't already end in s
    const lastWord = c.phrase.split(/[\s-]+/).pop() || "";
    if (
      lastWord.length >= 4 &&
      !/s$/i.test(lastWord) &&
      lastWord !== lastWord.toUpperCase()
    ) {
      pat += "s?";
      patternToTerm.set(`${key}s`, c.term);
    }
    regexParts.push(pat);
  }

  const regex = new RegExp(`\\b(?:${regexParts.join("|")})\\b`, "gi");
  return { regex, patternToTerm };
}

/**
 * Find non-overlapping inline term occurrences inside a plain English string.
 */
export function findInlineTermMatches(
  text: string,
  matcher: CompiledTermMatcher
): InlineTermMatch[] {
  if (!matcher.regex || !text) return [];
  const matches: InlineTermMatch[] = [];
  matcher.regex.lastIndex = 0;

  let m: RegExpExecArray | null;
  while ((m = matcher.regex.exec(text)) !== null) {
    const raw = m[0];
    if (!raw) break;
    const normSpace = raw.toLowerCase().replace(/[\s-]+/g, " ").trim();
    const normHyphen = raw.toLowerCase().replace(/\s+/g, " ").trim();
    const term =
      matcher.patternToTerm.get(normHyphen) ||
      matcher.patternToTerm.get(normSpace) ||
      matcher.patternToTerm.get(normSpace.replace(/s$/, "")) ||
      matcher.patternToTerm.get(normHyphen.replace(/s$/, ""));

    if (term) {
      matches.push({
        start: m.index,
        end: m.index + raw.length,
        term,
      });
    }
  }
  return matches;
}
