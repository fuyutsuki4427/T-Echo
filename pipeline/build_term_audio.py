"""Build a single Kokoro-82M (.m4a) pronunciation sprite for all glossary terms.

Run with kokoro_demo/.venv/Scripts/python.exe:
  kokoro_demo/.venv/Scripts/python.exe pipeline/build_term_audio.py
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import time
from pathlib import Path

if __package__:
    from . import config
    from .manifest_utils import atomic_write, cache_key, compute_model_fingerprint, remove_superseded, write_json
    from .tts_normalize import normalize_for_tts
else:
    import config
    from manifest_utils import atomic_write, cache_key, compute_model_fingerprint, remove_superseded, write_json
    from tts_normalize import normalize_for_tts

BOOK_ID = config.BOOK_ID
KOKORO_MODEL = config.KOKORO_MODEL
KOKORO_VOICES = config.KOKORO_VOICES
WORK_DIR = config.WORK_DIR

SAMPLE_RATE = 24000
TERM_GAP_MS = 260
DEFAULT_TERM_SPEED = 0.92

# Minor OCR/spacing cleanups from raw Chinese PDF index
EN_TYPO_FIXES = {
    "Foot cultch": "Foot clutch",
    "Warning fights": "Warning lights",
}
ZH_TYPO_FIXES = {
    "造作安全": "操作安全",
}


def sha256_text(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def silence(ms: int, sr: int = SAMPLE_RATE) -> np.ndarray:
    import numpy as np

    return np.zeros(int(sr * ms / 1000), dtype=np.float32)


def clean_zh_spacing(zh: str) -> str:
    # Collapse accidental intra-CJK spaces introduced by PDF text extraction
    zh = ZH_TYPO_FIXES.get(zh, zh)
    zh = re.sub(r"(?<=[\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])", "", zh)
    return zh.strip()


def term_to_tts(en: str) -> str:
    """Turn a glossary headword into clean spoken English for Kokoro."""
    t = en.strip()
    # Add space before opening paren if missing: "Color codes(controls)" -> "Color codes, controls"
    t = re.sub(r"\s*\(([^)]+)\)", r", \1", t)
    # Replace slashes with " or " when between words
    t = re.sub(r"(?<=[A-Za-z])/(?=[A-Za-z])", " or ", t)
    t = normalize_for_tts(t)
    # Collapse repeated punctuation/spaces
    t = re.sub(r"\s*,\s*,+", ", ", t)
    t = re.sub(r"\s{2,}", " ", t).strip(" ,")
    return t


def synthesize_term(
    kokoro: Kokoro,
    tts_text: str,
    cache_dir: Path,
    voice: str,
    lang: str,
    speed: float,
    fingerprint: str,
) -> tuple[np.ndarray, bool]:
    import numpy as np
    import soundfile as sf

    key = cache_key(tts_text, voice, lang, speed, fingerprint, kind="term")
    wav_path = cache_dir / f"{key}.wav"
    if wav_path.exists():
        data, sr = sf.read(wav_path, dtype="float32")
        if sr == SAMPLE_RATE and len(data) > 0:
            return data, True

    samples, sr = kokoro.create(tts_text, voice=voice, speed=speed, lang=lang)
    samples = np.asarray(samples, dtype=np.float32)
    if len(samples) > int(sr * 0.08):
        abs_s = np.abs(samples)
        nz = np.where(abs_s > 0.004)[0]
        if len(nz) > 0:
            pad_lead = int(sr * 0.035)
            pad_tail = int(sr * 0.055)
            lo = max(0, int(nz[0]) - pad_lead)
            hi = min(len(samples), int(nz[-1]) + pad_tail)
            samples = samples[lo:hi]
    sf.write(wav_path, samples, sr)
    return samples, False


def build_term_audio(
    voice: str = config.DEFAULT_VOICE,
    lang: str = config.DEFAULT_LANG,
    speed: float = DEFAULT_TERM_SPEED,
    bitrate: str = "48k",
    book_id: str = BOOK_ID,
    keep_old_audio: bool = False,
) -> None:
    import numpy as np
    import soundfile as sf
    from kokoro_onnx import Kokoro

    book_dir = config.get_book_content_dir(book_id)
    fingerprint = compute_model_fingerprint(KOKORO_MODEL, KOKORO_VOICES)
    terms_path = book_dir / "terms.json"
    data = json.loads(terms_path.read_text(encoding="utf-8"))
    terms = data["terms"]

    cache_dir = WORK_DIR / "terms_wav_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    audio_out_dir = book_dir / "audio"
    audio_out_dir.mkdir(parents=True, exist_ok=True)

    previous = {Path(data.get("terms_audio_url") or "").name}

    t0 = time.perf_counter()
    kokoro = Kokoro(str(KOKORO_MODEL), str(KOKORO_VOICES))
    print(f"[build_term_audio] Kokoro loaded in {time.perf_counter() - t0:.2f}s | terms={len(terms)}")

    chunks: list[np.ndarray] = [silence(120)]
    cur = len(chunks[0])
    cache_hits = 0
    synthesized = 0
    t_synth0 = time.perf_counter()

    for term in terms:
        en_raw = term["en"].strip()
        if en_raw in EN_TYPO_FIXES:
            term["en"] = EN_TYPO_FIXES[en_raw]
        term["zh"] = clean_zh_spacing(term["zh"])

        tts_text = term_to_tts(term["en"])
        if not tts_text:
            term.pop("audio", None)
            continue

        wav, hit = synthesize_term(kokoro, tts_text, cache_dir, voice, lang, speed, fingerprint)
        if hit:
            cache_hits += 1
        else:
            synthesized += 1

        start_ms = round(cur * 1000 / SAMPLE_RATE)
        chunks.append(wav)
        cur += len(wav)
        end_ms = round(cur * 1000 / SAMPLE_RATE)

        term["audio"] = {"start_ms": start_ms, "end_ms": end_ms}

        gap = silence(TERM_GAP_MS)
        chunks.append(gap)
        cur += len(gap)

    synth_elapsed = time.perf_counter() - t_synth0
    audio_arr = np.concatenate(chunks)
    dur_ms = round(len(audio_arr) * 1000 / SAMPLE_RATE)

    tmp_wav = WORK_DIR / "terms_pronunciation.wav"
    tmp_m4a = WORK_DIR / "terms_pronunciation.m4a"
    sf.write(tmp_wav, audio_arr, SAMPLE_RATE)

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(tmp_wav),
            "-c:a",
            "aac",
            "-b:a",
            bitrate,
            "-ac",
            "1",
            "-ar",
            str(SAMPLE_RATE),
            "-movflags",
            "+faststart",
            str(tmp_m4a),
        ],
        check=True,
    )

    short_hash = sha256_file(tmp_m4a)[:8]
    final_name = f"terms_pronunciation.{short_hash}.m4a"
    final_path = audio_out_dir / final_name
    atomic_write(final_path, tmp_m4a.read_bytes())
    size_bytes = final_path.stat().st_size

    tmp_wav.unlink(missing_ok=True)
    tmp_m4a.unlink(missing_ok=True)

    data["terms_audio_url"] = f"books/{book_id}/audio/{final_name}"
    write_json(terms_path, data)
    if not keep_old_audio:
        remove_superseded(audio_out_dir, previous, {final_name})

    rtf = (dur_ms / 1000) / synth_elapsed if synth_elapsed > 0 else 0
    print(
        f"[build_term_audio] DONE: {final_name} | {dur_ms / 60000:.1f} min | "
        f"{size_bytes / 1024 / 1024:.2f} MB | synth={synthesized}, cache={cache_hits} | "
        f"{synth_elapsed:.1f}s ({rtf:.1f}x realtime)"
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--voice", default=config.DEFAULT_VOICE)
    parser.add_argument("--lang", default=config.DEFAULT_LANG)
    parser.add_argument("--speed", type=float, default=DEFAULT_TERM_SPEED)
    parser.add_argument("--bitrate", default="48k")
    parser.add_argument("--book", default=BOOK_ID)
    parser.add_argument("--keep-old-audio", action="store_true")
    args = parser.parse_args()
    build_term_audio(
        book_id=args.book, keep_old_audio=args.keep_old_audio,
        voice=args.voice, lang=args.lang, speed=args.speed, bitrate=args.bitrate,
    )


if __name__ == "__main__":
    main()
