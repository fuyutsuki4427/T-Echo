"""Build section .m4a audio and exact millisecond timestamps using Kokoro-82M (ONNX).

Run with kokoro_demo/.venv/Scripts/python.exe:
  kokoro_demo/.venv/Scripts/python.exe pipeline/tts_build.py --chapter ch06
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import time
from pathlib import Path

if __package__:
    from . import config
    from .manifest_utils import atomic_write, cache_key, compute_model_fingerprint, remove_superseded, upsert_manifest_chapter
    from .tts_normalize import normalize_for_tts, split_sentences_with_offsets
    from .align_sentences import preserve_sentence_zh
else:
    import config
    from manifest_utils import atomic_write, cache_key, compute_model_fingerprint, remove_superseded, upsert_manifest_chapter
    from tts_normalize import normalize_for_tts, split_sentences_with_offsets
    from align_sentences import preserve_sentence_zh

BOOK_ID = config.BOOK_ID
KOKORO_MODEL = config.KOKORO_MODEL
KOKORO_VOICES = config.KOKORO_VOICES
WORK_DIR = config.WORK_DIR

SAMPLE_RATE = 24000
SENTENCE_GAP_MS = 180
BLOCK_GAP_MS = 420
HEADING_PRE_GAP_MS = 350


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


def synthesize_or_load(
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

    key = cache_key(tts_text, voice, lang, speed, fingerprint)
    wav_path = cache_dir / f"{key}.wav"
    if wav_path.exists():
        data, sr = sf.read(wav_path, dtype="float32")
        if sr == SAMPLE_RATE and len(data) > 0:
            return data, True

    samples, sr = kokoro.create(tts_text, voice=voice, speed=speed, lang=lang)
    samples = np.asarray(samples, dtype=np.float32)
    # Trim leading/trailing near-silence gently so highlight boundaries feel snappy
    if len(samples) > int(sr * 0.1):
        abs_s = np.abs(samples)
        nz = np.where(abs_s > 0.004)[0]
        if len(nz) > 0:
            pad = int(sr * 0.04)
            lo = max(0, int(nz[0]) - pad)
            hi = min(len(samples), int(nz[-1]) + pad)
            samples = samples[lo:hi]
    sf.write(wav_path, samples, sr)
    return samples, False


def build_chapter_audio(
    chapter_id: str,
    voice: str = config.DEFAULT_VOICE,
    lang: str = config.DEFAULT_LANG,
    speed: float = config.DEFAULT_SPEED,
    bitrate: str = "48k",
    book_id: str = BOOK_ID,
    keep_old_audio: bool = False,
) -> dict:
    import numpy as np
    import soundfile as sf
    from kokoro_onnx import Kokoro

    book_dir = config.get_book_content_dir(book_id)
    fingerprint = compute_model_fingerprint(KOKORO_MODEL, KOKORO_VOICES)
    ch_path = book_dir / "chapters" / f"{chapter_id}.json"
    chapter = json.loads(ch_path.read_text(encoding="utf-8"))

    cache_dir = WORK_DIR / chapter_id / "wav_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    audio_out_dir = book_dir / "audio"
    audio_out_dir.mkdir(parents=True, exist_ok=True)

    manifest_path = config.CONTENT_DIR / "manifest.json"
    previous = {Path(s.get("audio_url") or "").name for s in chapter["sections"]}
    # Reassembly can remove section URLs from the chapter before the audio rebuild.
    if manifest_path.exists():
        old_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        for book in old_manifest["books"]:
            if book["book_id"] == book_id:
                for entry in book["chapters"]:
                    if entry["chapter_id"] == chapter_id:
                        previous.update(Path(s["audio_url"]).name for s in entry.get("audio_sections", []))

    t_load0 = time.perf_counter()
    kokoro = Kokoro(str(KOKORO_MODEL), str(KOKORO_VOICES))
    print(f"[tts_build] Kokoro loaded in {time.perf_counter() - t_load0:.2f}s | voice={voice} speed={speed}")

    sections_meta = {s["section_id"]: s for s in chapter["sections"]}
    section_order = [s["section_id"] for s in chapter["sections"]]

    section_chunks: dict[str, list[np.ndarray]] = {sid: [] for sid in section_order}
    section_cursor_samples: dict[str, int] = {sid: 0 for sid in section_order}

    cache_hits = 0
    synthesized = 0
    t_synth0 = time.perf_counter()

    for block in chapter["blocks"]:
        sid = block["section_id"]
        btype = block["type"]

        # Figures without narrative body are skipped from continuous narration unless they have caption_en
        # Keeping figure captions out of the main continuous audio prevents jarring interruptions mid-paragraph;
        # users still see figures inline and can focus on clean prose narration.
        if btype == "figure":
            block["audio"] = None
            continue

        # Determine speakable English display text + sentences
        if btype == "list":
            items = block.get("items_en") or []
            lead = (block.get("en") or "").strip()
            sentences = []
            offset = 0
            if lead:
                for s in split_sentences_with_offsets(lead):
                    sentences.append(s)
                offset = len(lead) + 1
            for item in items:
                item_clean = item.strip()
                if not item_clean:
                    continue
                sentences.append(
                    {
                        "idx": len(sentences),
                        "text": item_clean,
                        "char_start": offset,
                        "char_end": offset + len(item_clean),
                    }
                )
                offset += len(item_clean) + 1
        elif btype == "quiz":
            qno = block.get("quiz_number", "")
            raw_en = (block.get("en") or "").strip()
            sentences = split_sentences_with_offsets(raw_en)
            if sentences and qno:
                # Speak "Question N." smoothly via tts_override on first sentence
                sentences[0]["tts_prefix"] = f"Question {qno}. "
        else:
            raw_en = (block.get("en") or "").strip()
            sentences = split_sentences_with_offsets(raw_en)

        if not sentences:
            block["audio"] = None
            continue

        chunks = section_chunks[sid]
        cur = section_cursor_samples[sid]

        if cur > 0:
            gap_ms = BLOCK_GAP_MS + (HEADING_PRE_GAP_MS if btype == "heading" else 0)
            gap = silence(gap_ms)
            chunks.append(gap)
            cur += len(gap)

        block_start_ms = round(cur * 1000 / SAMPLE_RATE)
        old_sentences = (block.get("audio") or {}).get("sentences")
        sent_timings = []

        for s_idx, sent in enumerate(sentences):
            if s_idx > 0:
                sg = silence(SENTENCE_GAP_MS)
                chunks.append(sg)
                cur += len(sg)

            tts_input = normalize_for_tts((sent.get("tts_prefix") or "") + sent["text"])
            if not tts_input:
                continue

            wav, hit = synthesize_or_load(kokoro, tts_input, cache_dir, voice, lang, speed, fingerprint)
            if hit:
                cache_hits += 1
            else:
                synthesized += 1

            s_start_ms = round(cur * 1000 / SAMPLE_RATE)
            chunks.append(wav)
            cur += len(wav)
            s_end_ms = round(cur * 1000 / SAMPLE_RATE)

            sent_timings.append(
                {
                    "idx": len(sent_timings),
                    "text": sent["text"],
                    "char_start": sent["char_start"],
                    "char_end": sent["char_end"],
                    "start_ms": s_start_ms,
                    "end_ms": s_end_ms,
                }
            )

        block_end_ms = round(cur * 1000 / SAMPLE_RATE)
        section_cursor_samples[sid] = cur
        preserve_sentence_zh(old_sentences, sent_timings)
        block["audio"] = {
            "section_id": sid,
            "start_ms": block_start_ms,
            "end_ms": block_end_ms,
            "sentences": sent_timings,
        }

    synth_elapsed = time.perf_counter() - t_synth0

    # Concatenate and encode each section to AAC-LC .m4a with +faststart (essential for iOS Safari seek!)
    audio_sections_manifest = []
    total_duration_ms = 0
    total_bytes = 0

    for sid in section_order:
        chunks = section_chunks[sid]
        if not chunks:
            for field in ("audio_url", "duration_ms", "size_bytes"):
                sections_meta[sid].pop(field, None)
            continue
        # Add 300ms tail silence
        chunks.append(silence(300))
        audio_arr = np.concatenate(chunks)
        dur_ms = round(len(audio_arr) * 1000 / SAMPLE_RATE)
        total_duration_ms += dur_ms

        tmp_wav = WORK_DIR / chapter_id / f"{sid}.wav"
        sf.write(tmp_wav, audio_arr, SAMPLE_RATE)

        tmp_m4a = WORK_DIR / chapter_id / f"{sid}.m4a"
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
        file_hash = sha256_file(tmp_m4a)
        short_hash = file_hash[:8]
        final_name = f"{sid}.{short_hash}.m4a"
        final_path = audio_out_dir / final_name
        atomic_write(final_path, tmp_m4a.read_bytes())
        size_bytes = final_path.stat().st_size
        total_bytes += size_bytes

        # Clean up temp section wav/m4a to save space
        tmp_wav.unlink(missing_ok=True)
        tmp_m4a.unlink(missing_ok=True)

        sec_info = sections_meta[sid]
        audio_rel = f"books/{book_id}/audio/{final_name}"
        sec_info["audio_url"] = audio_rel
        sec_info["duration_ms"] = dur_ms
        sec_info["size_bytes"] = size_bytes
        audio_sections_manifest.append(
            {
                "section_id": sid,
                "title_en": sec_info["title_en"],
                "title_zh": sec_info["title_zh"],
                "audio_url": audio_rel,
                "size_bytes": size_bytes,
                "duration_ms": dur_ms,
                "sha256": file_hash,
            }
        )

    chapter["duration_ms"] = total_duration_ms
    chapter["voice"] = {"engine": "kokoro-82m-onnx", "voice_id": voice, "lang": lang, "speed": speed}
    ch_json_str = json.dumps(chapter, ensure_ascii=False, indent=2)
    atomic_write(ch_path, ch_json_str.encode("utf-8"))

    # Update content/manifest.json
    word_count_en = sum(
        len((b.get("en") or "").split()) + sum(len(x.split()) for x in (b.get("items_en") or []))
        for b in chapter["blocks"]
        if b["type"] != "figure"
    )
    ch_entry = {
        "chapter_id": chapter_id,
        "order": chapter["order"],
        "title_en": chapter["title_en"],
        "title_zh": chapter["title_zh"],
        "chapter_url": f"books/{book_id}/chapters/{chapter_id}.json",
        "cover_image": chapter.get("cover_image"),
        "page_range_en": chapter.get("page_range_en", ""),
        "block_count": len(chapter["blocks"]),
        "word_count_en": word_count_en,
        "duration_ms": total_duration_ms,
        "text_hash": f"sha256:{sha256_text(ch_json_str)[:16]}",
        "audio_sections": audio_sections_manifest,
    }

    manifest = upsert_manifest_chapter(
        manifest_path, config.get_book_config(book_id), ch_entry,
        voice=chapter["voice"], content_version=time.strftime("%Y.%m.%d-p0"),
    )
    if not keep_old_audio:
        current = {
            Path(section["audio_url"]).name
            for book in manifest["books"] if book["book_id"] == book_id
            for entry in book["chapters"] for section in entry.get("audio_sections", [])
        }
        remove_superseded(audio_out_dir, previous, current)

    rtf = (total_duration_ms / 1000) / synth_elapsed if synth_elapsed > 0 else 0
    print(
        f"[tts_build] DONE {chapter_id}: {len(audio_sections_manifest)} sections | "
        f"total audio {total_duration_ms / 60000:.1f} min | {total_bytes / 1024 / 1024:.2f} MB | "
        f"synthesized={synthesized}, cache_hits={cache_hits} | elapsed={synth_elapsed:.1f}s ({rtf:.1f}x realtime)"
    )
    return ch_entry


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chapter", default="ch06")
    parser.add_argument("--voice", default=config.DEFAULT_VOICE)
    parser.add_argument("--lang", default=config.DEFAULT_LANG)
    parser.add_argument("--speed", type=float, default=config.DEFAULT_SPEED)
    parser.add_argument("--bitrate", default="48k")
    parser.add_argument("--book", default=BOOK_ID)
    parser.add_argument("--keep-old-audio", action="store_true")
    args = parser.parse_args()
    build_chapter_audio(
        args.chapter, book_id=args.book, keep_old_audio=args.keep_old_audio,
        voice=args.voice, lang=args.lang, speed=args.speed, bitrate=args.bitrate,
    )


if __name__ == "__main__":
    main()
