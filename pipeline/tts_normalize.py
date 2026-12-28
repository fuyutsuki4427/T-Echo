"""FMO technical manual English Display-Text -> TTS-Text normalization.

Never mutates display text; only produces clean phonetic-friendly input for Kokoro-82M.
"""

from __future__ import annotations

import re

# Acronyms that should be spelled letter-by-letter or given explicit spoken forms
ACRONYM_MAP: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bLP-Gas\b", re.I), "L P gas"),
    (re.compile(r"\bLP\s+gas\b", re.I), "L P gas"),
    (re.compile(r"\bPTOs\b"), "P T Os"),
    (re.compile(r"\bPTO's\b"), "P T Os"),
    (re.compile(r"\bPTO\b"), "P T O"),
    (re.compile(r"\bROPS\b"), "R O P S"),
    (re.compile(r"\bASAE\b"), "A S A E"),
    (re.compile(r"\bSAE\b"), "S A E"),
    (re.compile(r"\bSMV\b"), "S M V"),
    (re.compile(r"\bFMO\b"), "F M O"),
    (re.compile(r"\bFOS\b"), "F O S"),
    (re.compile(r"\bCB\b"), "C B"),
    (re.compile(r"\bTV\b"), "T V"),
    (re.compile(r"\b3-POINT\b", re.I), "three-point"),
    (re.compile(r"\bAPI\s+GL-?(\d+)\b", re.I), r"A P I G L \1"),
]

# Proper nouns / technical words that benefit from gentle phonetic hints
PRONUNCIATION_HINTS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bFroelich\b"), "Fray-lick"),
    (re.compile(r"\b(rpm|RPM)\b"), "R P M"),
    (re.compile(r"\b(mph|MPH)\b"), "miles per hour"),
    (re.compile(r"\b(kph|km/h|KPH)\b"), "kilometers per hour"),
]

# Common ALL-CAPS words that should stay uppercase (acronyms) when normalizing ALL-CAPS phrases
KEEP_ACRONYMS = {"PTO", "LP", "SAE", "ROPS", "FMO", "FOS", "ASAE", "SMV", "API", "RPM", "MPH", "KPH", "TV", "CB", "AC", "DC", "USB"}


def _de_shout_allcaps(text: str) -> str:
    """Convert shouting ALL-CAPS English words (length >= 3, not acronyms) to normal case so Kokoro doesn't spell them out."""

    def repl_phrase(m: re.Match[str]) -> str:
        phrase = m.group(0)
        words = phrase.split(" ")
        out = []
        for idx, w in enumerate(words):
            core = re.sub(r"[^A-Za-z]", "", w)
            if core in KEEP_ACRONYMS or len(core) <= 1:
                out.append(w)
            else:
                out.append(w.capitalize() if idx == 0 else w.lower())
        return " ".join(out)

    # Multi-word ALL-CAPS runs (e.g. STOP THE ENGINE IMMEDIATELY, OIL PRESSURE WARNING LIGHT)
    text = re.sub(r"\b[A-Z]{2,}(?:\s+[A-Z0-9\-]{2,}){1,}\b", repl_phrase, text)

    # Single ALL-CAPS words >= 4 letters not in acronym list (e.g. YELLOW, BLACK, NOTE, IMPORTANT)
    def repl_word(m: re.Match[str]) -> str:
        w = m.group(0)
        if w in KEEP_ACRONYMS:
            return w
        return w.capitalize() if m.start() == 0 else w.lower()

    text = re.sub(r"\b[A-Z]{4,}\b", repl_word, text)
    return text


def normalize_for_tts(text: str) -> str:
    """Transform display English text into clean spoken English for Kokoro TTS."""
    t = text.strip()
    if not t:
        return ""

    # Normalize dashes / typographic quotes
    t = t.replace("\u2014", ", ").replace("\u2013", " to ").replace("—", ", ").replace("–", " to ")
    t = t.replace("\u2018", "'").replace("\u2019", "'").replace("\u201c", '"').replace("\u201d", '"')

    # Figure references: "(Fig. 12)" -> ", see figure 12," or "Fig. 12" -> "Figure 12"
    t = re.sub(r"\(\s*Fig\.?\s*(\d+[A-Za-z]?)\s*\)", r", figure \1,", t)
    t = re.sub(r"\(\s*see\s+Fig\.?\s*(\d+[A-Za-z]?)\s*\)", r", see figure \1,", t, flags=re.I)
    t = re.sub(r"\(\s*item\s+(\d+),\s*Fig\.?\s*(\d+)\s*\)", r", item \1, figure \2,", t, flags=re.I)
    t = re.sub(r"\bFig\.?\s*(\d+[A-Za-z]?)\b", r"Figure \1", t)
    t = re.sub(r"\bFigs\.?\s*(\d+)\s*(?:and|&)\s*(\d+)\b", r"Figures \1 and \2", t)

    # De-shout ALL-CAPS emphasis before acronym expansion
    t = _de_shout_allcaps(t)

    # Temperature ranges & values
    t = re.sub(r"-(\d+(?:\.\d+)?)\s*°\s*to\s*(\d+(?:\.\d+)?)\s*°\s*F\b", r"minus \1 to \2 degrees Fahrenheit", t)
    t = re.sub(r"(\d+(?:\.\d+)?)\s*°\s*F\b", r"\1 degrees Fahrenheit", t)
    t = re.sub(r"(\d+(?:\.\d+)?)\s*°\s*C\b", r"\1 degrees Celsius", t)
    t = re.sub(r"(\d+(?:\.\d+)?)\s*°(?![FC]\b)", r"\1 degrees", t)

    # Measurement units (with metric parentheticals)
    t = re.sub(r"\(\s*(\d+(?:\.\d+)?)\s*to\s*(\d+(?:\.\d+)?)\s*cm\s*\)", r", \1 to \2 centimeters,", t)
    t = re.sub(r"\(\s*(\d+(?:\.\d+)?)\s*cm\s*\)", r", or \1 centimeters,", t)
    t = re.sub(r"\(\s*(\d+(?:\.\d+)?)\s*mm\s*\)", r", or \1 millimeters,", t)
    t = re.sub(r"\(\s*(\d+(?:\.\d+)?)\s*kW\s*\)", r", or \1 kilowatts,", t, flags=re.I)
    t = re.sub(r"\(\s*(\d+(?:\.\d+)?)\s*kg\s*\)", r", or \1 kilograms,", t, flags=re.I)

    t = re.sub(r"(\d+(?:\.\d+)?)\s*-\s*hp\b", r"\1 horsepower", t, flags=re.I)
    t = re.sub(r"(\d+(?:\.\d+)?)\s*hp\b", r"\1 horsepower", t, flags=re.I)
    t = re.sub(r"(\d+(?:\.\d+)?)\s*kW\b", r"\1 kilowatts", t, flags=re.I)
    t = re.sub(r"(\d+(?:\.\d+)?)\s*kPa\b", r"\1 kilopascals", t, flags=re.I)
    t = re.sub(r"(\d+(?:\.\d+)?)\s*psi\b", r"\1 P S I", t, flags=re.I)
    t = re.sub(r"(\d+(?:\.\d+)?)\s*cm\b", r"\1 centimeters", t)
    t = re.sub(r"(\d+(?:\.\d+)?)\s*mm\b", r"\1 millimeters", t)
    t = re.sub(r"(\d+(?:\.\d+)?)\s*lbs?\.?\b", r"\1 pounds", t, flags=re.I)

    unicode_fractions = {
        "½": ("one half", "a half"),
        "¼": ("one quarter", "a quarter"),
        "¾": ("three quarters", "three quarters"),
    }
    for symbol, (standalone, mixed) in unicode_fractions.items():
        t = re.sub(r"(?<=\d)" + symbol, " and " + mixed, t)
        t = t.replace(symbol, standalone)

    fractions = {
        "1/2": "one half", "1/3": "one third", "2/3": "two thirds",
        "1/4": "one quarter", "3/4": "three quarters", "1/8": "one eighth",
        "3/8": "three eighths", "5/8": "five eighths", "7/8": "seven eighths",
    }
    t = re.sub(r"(?<![\w/-])\d/\d(?![\w/-])",
               lambda m: fractions.get(m[0], m[0]), t)

    # Numeric ranges like 6 to 15, 540/1000
    t = re.sub(r"\b540/1000\b", "540 or 1000", t)
    t = re.sub(r"(?<!/)\b(\d+)-(\d+)\b(?!/)", r"\1 to \2", t)

    # Parenthetical units
    t = re.sub(r"\(\s*rpm\s*\)", ", R P M,", t, flags=re.I)
    t = re.sub(r"\(\s*mph\s*\)", ", miles per hour,", t, flags=re.I)
    t = re.sub(r"\(\s*kph\s*\)", ", kilometers per hour,", t, flags=re.I)

    # Acronyms and technical pronunciation hints
    for pat, rep in ACRONYM_MAP:
        t = pat.sub(rep, t)
    for pat, rep in PRONUNCIATION_HINTS:
        t = pat.sub(rep, t)

    # Fill-in-the-blank underscores in quiz questions -> spoken "blank"
    t = re.sub(r"_{3,}", " blank ", t)

    # Clean punctuation collisions
    t = re.sub(r"\s+,", ",", t)
    t = re.sub(r",\s*,+", ",", t)
    t = re.sub(r",\s*\.", ".", t)
    t = re.sub(r"\(\s*,", "(", t)
    t = re.sub(r",\s*\)", ")", t)
    t = re.sub(r"\s{2,}", " ", t).strip()
    return t


# Abbreviations that should not trigger sentence splitting
_ABBREV_RE = re.compile(r"\b(?:Fig|Figs|No|Nos|etc|vs|approx|min|max|sec|hr|hrs|Dr|Mr|Mrs|St)\.$", re.I)


def split_sentences_with_offsets(text: str) -> list[dict]:
    """Keep closing quotes in the original display span.

    >>> split_sentences_with_offsets("“Stop.” Restart.")[0]["char_end"]
    7
    """
    if not text or not text.strip():
        return []

    spans: list[tuple[int, int]] = []
    n = len(text)
    start = 0
    i = 0
    while i < n:
        ch = text[i]
        if ch in ".!?":
            # Consume closing quotes/parens right after punctuation
            j = i + 1
            while j < n and text[j] in '"\')]}”’':
                j += 1
            # Check if followed by whitespace + uppercase/digit/quote or end of text
            at_end = j >= n
            next_ws = (not at_end) and text[j].isspace()
            if at_end or next_ws:
                # Do not split on abbreviations like "Fig." or decimal numbers like "1.5"
                if ch == "." and _ABBREV_RE.search(text[start : i + 1]):
                    i += 1
                    continue
                if ch == "." and i > 0 and i + 1 < n and text[i - 1].isdigit() and text[i + 1].isdigit():
                    i += 1
                    continue
                # Find trimmed char_start / char_end
                cs = start
                while cs < j and text[cs].isspace():
                    cs += 1
                ce = j
                while ce > cs and text[ce - 1].isspace():
                    ce -= 1
                if ce > cs:
                    spans.append((cs, ce))
                start = j
                while start < n and text[start].isspace():
                    start += 1
                i = start
                continue
        i += 1

    if start < n:
        cs = start
        while cs < n and text[cs].isspace():
            cs += 1
        ce = n
        while ce > cs and text[ce - 1].isspace():
            ce -= 1
        if ce > cs:
            spans.append((cs, ce))

    return [
        {
            "idx": idx,
            "text": text[cs:ce],
            "char_start": cs,
            "char_end": ce,
        }
        for idx, (cs, ce) in enumerate(spans)
    ]
