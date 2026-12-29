"""Extract a book's vocabulary and optionally publish a Kokoro-82M sprite."""
from __future__ import annotations

import argparse
from array import array
from collections import defaultdict
import io
import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
import wave

if __package__:
    from . import config, manifest_utils
    from .build_term_audio import SAMPLE_RATE, sha256_file, term_to_tts
else:
    import config
    import manifest_utils
    from build_term_audio import SAMPLE_RATE, sha256_file, term_to_tts

LEXICON = config.PIPELINE_DIR / "data" / "vocab_lexicon.json"
PHRASES = config.PIPELINE_DIR / "data" / "phrases_lexicon.json"
DEFAULT_SPEED = 0.92
GAP_MS = 240
WORD = re.compile(r"[A-Za-z]+(?:[-'][A-Za-z]+)*")
IRREGULAR = {
    "bled": "bleed", "ran": "run", "went": "go", "gone": "go",
    "am": "be", "is": "be", "are": "be", "was": "be", "were": "be",
    "been": "be", "has": "have", "had": "have", "did": "do", "done": "do",
    "made": "make", "took": "take", "taken": "take", "drove": "drive",
    "driven": "drive", "broke": "break", "broken": "break", "held": "hold",
    "kept": "keep", "left": "leave", "fell": "fall", "fallen": "fall",
    "saw": "see", "seen": "see", "wore": "wear", "worn": "wear",
    "teeth": "tooth", "feet": "foot", "men": "man", "children": "child",
    "better": "good", "best": "good", "worse": "bad", "worst": "bad",
}


def stems(word):
    if word.endswith("'s"):
        yield word[:-2]
    for ending, replacements in (("ies", ["y"]), ("ied", ["y"]), ("ves", ["f", "fe"]),
                                 ("ier", ["y"]), ("iest", ["y"]),
                                 ("s", [""]), ("es", [""]), ("ed", ["", "e"]),
                                 ("ing", ["", "e"]), ("er", ["", "e"]), ("est", ["", "e"])):
        if word.endswith(ending):
            base = word[:-len(ending)]
            for replacement in replacements:
                yield base + replacement
            if ending in ("ed", "ing", "er", "est") and re.search(r"([^aeiou])\1$", base):
                yield base[:-1]


def resolve(word, index, lexicon):
    if word in index:
        return index[word]
    if IRREGULAR.get(word) in lexicon:
        return IRREGULAR[word]
    return next((stem for stem in stems(word) if stem in lexicon), None)


def phrase_pattern(value, separator=r"[\s-]+"):
    return separator.join(re.escape(part) for part in re.split(r"[\s-]+", value.strip()))


def compile_phrases(phrases):
    patterns = []
    for phrase in phrases:
        for variant in sorted(phrase.get("variants") or [phrase["en"]], key=len, reverse=True):
            patterns.append((phrase["id"], re.compile(
                rf"(?=\b({phrase_pattern(variant)})\b)", re.I)))
        split = phrase.get("split")
        if not split or split["max_gap_words"] < 1:
            continue
        particles = split["particle"]
        if isinstance(particles, str):
            particles = [particles]
        horizontal = r"[^\S\r\n]+"
        gap = r"[^\S\r\n,]+"
        if split.get("allow_comma", phrase.get("allow_comma", False)):
            gap = r"(?:[^\S\r\n]+|,[^\S\r\n]*)"
        verbs = "|".join(phrase_pattern(v, horizontal) for v in split["verb_forms"])
        # A lazy gap selects the nearest particle. Never consume sentence punctuation.
        between = rf"(?:{gap}{WORD.pattern}){{1,{split['max_gap_words']}}}?{gap}"
        for particle in particles:
            part = phrase_pattern(particle, r"(?:[^\S\r\n]|-)+")
            patterns.append((phrase["id"], re.compile(
                rf"(?=\b({verbs}){between}({part})\b)", re.I)))
    return patterns


def utf16_index(text: str, pos: int) -> int:
    return len(text[:pos].encode("utf-16-le")) // 2


def match_phrases(text, patterns):
    candidates = []
    ascii_only = text.isascii()
    for entry_id, pattern in patterns:
        # Lookahead also finds candidates starting inside an earlier match.
        for match in pattern.finditer(text):
            spans = [list(match.span(i)) for i in range(1, pattern.groups + 1)]
            length = sum(end - start for start, end in spans)
            candidates.append((len(spans), -length, spans, entry_id))

    occupied = set()
    hits = []
    for _, _, spans, entry_id in sorted(candidates):
        positions = {i for start, end in spans for i in range(start, end)}
        if occupied.isdisjoint(positions):
            occupied.update(positions)
            out_spans = (
                spans
                if ascii_only
                else [[utf16_index(text, start), utf16_index(text, end)] for start, end in spans]
            )
            hits.append(dict(entry_id=entry_id, spans=out_spans))
    return sorted(hits, key=lambda hit: hit["spans"])


def fields(block):
    yield "en", block.get("en")
    for i, item in enumerate(block.get("items_en") or []):
        yield f"item:{i}", item


def extract(book_dir, lexicon, phrases):
    index = {lemma: lemma for lemma in lexicon}
    for lemma, spec in lexicon.items():
        for form in spec.get("forms", []):
            index.setdefault(form.lower(), lemma)
    patterns = compile_phrases(phrases)
    phrase_by_id = {p["id"]: p for p in phrases}
    chapters = defaultdict(set)
    forms = defaultdict(set)
    phrase_spans = {}
    uncovered = set()
    occurrences = 0

    def record_word(word, chapter_id):
        lemma = resolve(word, index, lexicon)
        if lemma:
            chapters[f"w:{lemma}"].add(chapter_id)
            if word != lemma:
                forms[lemma].add(word)
        elif "-" in word:
            for part in word.split("-"):
                record_word(part, chapter_id)
        else:
            uncovered.add(word)

    for path in sorted((book_dir / "chapters").glob("*.json")):
        chapter = json.loads(path.read_text(encoding="utf-8"))
        chapter_id = chapter.get("chapter_id", path.stem)
        for block in chapter["blocks"]:
            for key, text in fields(block):
                if not text:
                    continue
                hits = match_phrases(text, patterns)
                if hits:
                    phrase_spans.setdefault(block["block_id"], {})[key] = hits
                    occurrences += len(hits)
                    for hit in hits:
                        chapters[hit["entry_id"]].add(chapter_id)
                for token in WORD.findall(text):
                    record_word(token.lower(), chapter_id)

    entries = []
    for entry_id, ids in sorted(chapters.items()):
        if entry_id in phrase_by_id:
            spec = phrase_by_id[entry_id]
            entry = dict(id=entry_id, kind="phrase", en=spec["en"])
        else:
            lemma = entry_id[2:]
            spec = lexicon[lemma]
            entry = dict(id=entry_id, kind="word", en=lemma, forms=sorted(forms[lemma]))
        entry.update(pos=spec["pos"], zh=spec["zh"], chapter_ids=sorted(ids))
        for key in ("ipa", "note"):
            if spec.get(key):
                entry[key] = spec[key]
        entries.append(entry)
    words = len(forms)
    print(f"[build_vocab] matched words={words}, matched phrases={len(entries) - words}, "
          f"phrase occurrences={occurrences}, uncovered surface words={len(uncovered)} "
          f"{', '.join(sorted(uncovered)[:30])}")
    return entries, phrase_spans, uncovered


def fill_ipa(entries):
    missing = [entry for entry in entries if not entry.get("ipa")]
    if not missing:
        return
    try:
        import espeakng_loader
        from phonemizer import phonemize
        from phonemizer.backend.espeak.wrapper import EspeakWrapper

        EspeakWrapper.set_library(espeakng_loader.get_library_path())
        if hasattr(EspeakWrapper, "set_data_path"):
            EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
        sounds = phonemize([entry["en"] for entry in missing], language="en-us",
                           backend="espeak", with_stress=True, strip=True)
    except Exception:
        # Optional native library and phonemizer versions vary by platform.
        return
    if len(sounds) == len(missing):
        for entry, sound in zip(missing, sounds):
            if sound:
                entry["ipa"] = f"/{sound}/"


def configure_wav(stream):
    stream.setnchannels(1)
    stream.setsampwidth(2)
    stream.setframerate(SAMPLE_RATE)


def cached_pcm(path, synthesize):
    if path.is_file():
        with wave.open(str(path), "rb") as source:
            if (source.getnchannels(), source.getsampwidth(), source.getframerate()) == (1, 2, SAMPLE_RATE):
                pcm = source.readframes(source.getnframes())
                if pcm and len(pcm) == 2 * source.getnframes():
                    return pcm

    samples, rate = synthesize()
    if rate != SAMPLE_RATE or not len(samples):
        raise ValueError("Expected nonempty 24 kHz Kokoro audio")
    # Trim leading/trailing silence like build_term_audio so word playback starts crisply
    if len(samples) > int(rate * 0.08):
        nz = [i for i, s in enumerate(samples) if abs(float(s)) > 0.004]
        if nz:
            lo = max(0, nz[0] - int(rate * 0.035))
            hi = min(len(samples), nz[-1] + int(rate * 0.055))
            samples = samples[lo:hi]
    pcm = array("h", (max(-32768, min(32767, round(float(s) * 32768))) for s in samples))
    if sys.byteorder != "little":
        pcm.byteswap()
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as output:
        configure_wav(output)
        output.writeframes(pcm.tobytes())
    manifest_utils.atomic_write(path, buffer.getvalue())
    return pcm.tobytes()


def build_sprite(entries, audio_dir, work_dir, voice, lang, speed, bitrate):
    fingerprint = manifest_utils.compute_model_fingerprint(config.KOKORO_MODEL, config.KOKORO_VOICES)
    cache = work_dir / "vocab_wav_cache"
    cache.mkdir(parents=True, exist_ok=True)
    model = None

    def synthesize(text):
        nonlocal model
        if model is None:
            from kokoro_onnx import Kokoro
            model = Kokoro(str(config.KOKORO_MODEL), str(config.KOKORO_VOICES))
        return model.create(text, voice=voice, lang=lang, speed=speed)

    with TemporaryDirectory(dir=work_dir) as tmp:
        wav = Path(tmp) / "vocab.wav"
        encoded = wav.with_suffix(".m4a")
        with wave.open(str(wav), "wb") as output:
            configure_wav(output)
            output.writeframesraw(bytes(2 * SAMPLE_RATE * 120 // 1000))
            gap = bytes(2 * SAMPLE_RATE * GAP_MS // 1000)
            for entry in entries:
                text = term_to_tts(entry["en"])
                key = manifest_utils.cache_key(text, voice, lang, speed, fingerprint, kind="vocab")
                pcm = cached_pcm(cache / f"{key}.wav", lambda: synthesize(text))
                start_ms = round(output.tell() * 1000 / SAMPLE_RATE)
                output.writeframesraw(pcm)
                entry["audio"] = dict(start_ms=start_ms, end_ms=round(output.tell() * 1000 / SAMPLE_RATE))
                output.writeframesraw(gap)

        subprocess.run([
            "ffmpeg", "-y", "-loglevel", "error", "-i", str(wav),
            "-c:a", "aac", "-profile:a", "aac_low", "-b:a", bitrate,
            "-ac", "1", "-ar", str(SAMPLE_RATE), "-movflags", "+faststart", str(encoded),
        ], check=True)
        name = f"vocab_pronunciation.{sha256_file(encoded)[:8]}.m4a"
        manifest_utils.atomic_write(audio_dir / name, encoded.read_bytes())
        return name


def build_vocab(book_id: str = config.BOOK_ID, *, book_dir: Path | None = None,
                manifest_path: Path | None = None, lexicon_path: Path = LEXICON,
                phrases_path: Path = PHRASES, work_dir: Path | None = None,
                voice: str = config.DEFAULT_VOICE, lang: str = config.DEFAULT_LANG,
                speed: float = DEFAULT_SPEED, bitrate: str = "48k", no_audio: bool = False,
                keep_old_audio: bool = False, check_coverage: bool = False,
                update_manifest: bool = True) -> dict:
    book_dir = book_dir or config.get_book_content_dir(book_id)
    manifest_path = manifest_path or book_dir.parent.parent / "manifest.json"
    lexicon = json.loads(lexicon_path.read_text(encoding="utf-8"))
    phrases = json.loads(phrases_path.read_text(encoding="utf-8"))
    entries, spans, uncovered = extract(book_dir, lexicon, phrases)
    if check_coverage and any(len(word) >= 2 for word in uncovered):
        raise ValueError("Vocabulary coverage failed: uncovered words remain")
    fill_ipa(entries)
    data = dict(book_id=book_id, entries=entries, phrase_spans=spans)
    path = book_dir / "vocab.json"
    audio_dir = book_dir / "audio"
    previous = set()
    if entries and not no_audio:
        if path.is_file():
            old = json.loads(path.read_text(encoding="utf-8"))
            name = Path(old.get("vocab_audio_url") or "").name
            if re.fullmatch(r"vocab_pronunciation\.[0-9a-f]{8}\.m4a", name):
                previous.add(name)
        sprite = build_sprite(entries, audio_dir, work_dir or config.WORK_DIR,
                              voice, lang, speed, bitrate)
        data["vocab_audio_url"] = f"books/{book_id}/audio/{sprite}"
    manifest_utils.write_json(path, data)
    if update_manifest:
        manifest_utils.update_manifest_book_vocab_url(
            manifest_path, book_id, f"books/{book_id}/vocab.json")
    if previous and not keep_old_audio:
        manifest_utils.remove_superseded(audio_dir, previous, {sprite})
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lexicon", dest="lexicon_path", type=Path, default=LEXICON)
    parser.add_argument("--phrases", dest="phrases_path", type=Path, default=PHRASES)
    parser.add_argument("--book", dest="book_id", default=config.BOOK_ID)
    parser.add_argument("--voice", default=config.DEFAULT_VOICE)
    parser.add_argument("--lang", default=config.DEFAULT_LANG)
    parser.add_argument("--speed", type=float, default=DEFAULT_SPEED)
    parser.add_argument("--bitrate", default="48k")
    parser.add_argument("--no-audio", action="store_true")
    parser.add_argument("--keep-old-audio", action="store_true")
    parser.add_argument("--check-coverage", action="store_true")
    parser.add_argument("--update-manifest", action=argparse.BooleanOptionalAction, default=True)
    args = parser.parse_args()
    try:
        build_vocab(**vars(args))
    except ValueError as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
