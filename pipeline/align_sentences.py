"""Align Chinese translations with existing chapter audio timings."""
from __future__ import annotations

import argparse
from collections import defaultdict, deque
import hashlib
import json
from pathlib import Path
import re


_BOUNDARY = re.compile(r"""[。！？][”’）】》"')\]]*""")


def split_zh_sentences(text: str) -> list[str]:
    """Keep terminal punctuation, adjacent closers and any unterminated tail."""
    parts = []
    start = 0
    for match in _BOUNDARY.finditer(text):
        parts.append(text[start:match.end()].strip())
        start = match.end()
    tail = text[start:].strip()
    if tail:
        parts.append(tail)
    return parts


def is_bare_number_sentence(text: str) -> bool:
    return re.fullmatch(r"\d+\.", text.strip()) is not None


def preserve_sentence_zh(old_sentences: list[dict] | None, new_sentences: list[dict]) -> int:
    """Reserve exact matches first so shifted duplicates cannot consume them."""
    old = [s for s in old_sentences or [] if isinstance(s.get("zh"), str)]
    exact = defaultdict(deque)
    for i, sentence in enumerate(old):
        if "idx" in sentence:
            exact[sentence["idx"], sentence["text"]].append(i)

    used = set()
    pending = []
    for sentence in new_sentences:
        matches = exact.get((sentence.get("idx"), sentence["text"]))
        if matches:
            i = matches.popleft()
            sentence["zh"] = old[i]["zh"]
            used.add(i)
        else:
            pending.append(sentence)

    remaining = defaultdict(deque)
    for i, sentence in enumerate(old):
        if i not in used:
            remaining[sentence["text"].strip()].append(sentence["zh"])
    count = len(used)
    for sentence in pending:
        translations = remaining.get(sentence["text"].strip())
        if translations:
            sentence["zh"] = translations.popleft()
            count += 1
    return count


def _assign(sentences: list[dict], translations: list[str]) -> bool:
    if len(sentences) != len(translations):
        return False
    for sentence, translation in zip(sentences, translations):
        sentence["zh"] = translation
    return True


def _align_text(sentences: list[dict], zh: str) -> bool:
    return _assign(sentences, [zh] if len(sentences) == 1 else split_zh_sentences(zh))


def _align_block(block: dict, sentences: list[dict], overrides: dict) -> str | None:
    """Return the successful strategy, retaining known partial matches on failure."""
    block_id = block["block_id"]
    if block_id in overrides:
        values = overrides[block_id]
        if not isinstance(values, list) or not all(isinstance(v, str) for v in values):
            raise ValueError(f"{block_id}: override must be a list of strings")
        if not _assign(sentences, values):
            raise ValueError(f"{block_id}: expected {len(sentences)} translations, got {len(values)}")
        return "override_blocks"

    zh = (block.get("zh") or "").strip()
    if len(sentences) == 1:
        sentences[0]["zh"] = zh
        return "single_sentence_blocks"

    if block.get("type") == "list":
        items_en = block.get("items_en") or []
        items_zh = block.get("items_zh") or []
        n = len(items_en)
        if n and n == len(items_zh) and (
            [s["text"].strip() for s in sentences[-n:]] == [x.strip() for x in items_en]
        ):
            _assign(sentences[-n:], items_zh)
            lead = sentences[:-n]
            if not lead or _align_text(lead, zh):
                return "list_blocks"
            return None
    elif is_bare_number_sentence(sentences[0]["text"]):
        sentences[0]["zh"] = ""
        sentences = sentences[1:]

    return "exact_split_blocks" if _align_text(sentences, zh) else None


def align_chapter_sentences(
    chapter: dict, overrides: dict[str, list[str]] | None = None
) -> tuple[dict, dict]:
    """Annotate the chapter in place and report complete and partial coverage."""
    stats = {
        "total_audio_blocks": 0,
        "aligned_blocks": 0,
        "override_blocks": 0,
        "single_sentence_blocks": 0,
        "exact_split_blocks": 0,
        "list_blocks": 0,
        "unresolved_blocks": [],
        "total_sentences": 0,
        "sentences_with_zh": 0,
    }
    for block in chapter["blocks"]:
        sentences = (block.get("audio") or {}).get("sentences")
        if not sentences:
            continue
        stats["total_audio_blocks"] += 1
        stats["total_sentences"] += len(sentences)
        strategy = _align_block(block, sentences, overrides or {})
        if strategy:
            stats[strategy] += 1
            stats["aligned_blocks"] += 1
        else:
            stats["unresolved_blocks"].append(block["block_id"])
        stats["sentences_with_zh"] += sum(isinstance(s.get("zh"), str) for s in sentences)
    return chapter, stats


def update_manifest_text_hash(manifest_path: Path, chapter_id: str, chapter_json_str: str) -> bool:
    if not manifest_path.is_file():
        return False
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for book in manifest.get("books", []):
        for entry in book.get("chapters", []):
            if entry.get("chapter_id") == chapter_id:
                digest = hashlib.sha256(chapter_json_str.encode("utf-8")).hexdigest()
                entry["text_hash"] = f"sha256:{digest[:16]}"
                manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
                return True
    return False


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chapter")
    parser.add_argument("--input", type=Path)
    parser.add_argument("--overrides", type=Path)
    parser.add_argument("--check", action="store_true", help="Check without writing, exit 2 if unresolved")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--update-manifest", action="store_true")
    args = parser.parse_args()

    if args.input:
        path = args.input.resolve()
        root = path.parent
        if root.name == "chapters" and root.parent.parent.name == "books":
            root = root.parent.parent.parent
        manifest_path = root / "manifest.json"
    else:
        if not args.chapter:
            parser.error("provide --chapter or --input")
        if __package__:
            from .config import BOOK_CONTENT_DIR, CONTENT_DIR
        else:
            from config import BOOK_CONTENT_DIR, CONTENT_DIR
        path = BOOK_CONTENT_DIR / "chapters" / f"{args.chapter}.json"
        manifest_path = CONTENT_DIR / "manifest.json"

    chapter = json.loads(path.read_text(encoding="utf-8"))
    overrides = json.loads(args.overrides.read_text(encoding="utf-8")) if args.overrides else None
    if overrides is not None and not isinstance(overrides, dict):
        raise ValueError("overrides file must contain a JSON object mapping block_id to list[str]")
    chapter, stats = align_chapter_sentences(chapter, overrides)
    print(json.dumps(stats, ensure_ascii=True, indent=2))
    if not (args.dry_run or args.check):
        serialized = json.dumps(chapter, ensure_ascii=False, indent=2)
        path.write_text(serialized, encoding="utf-8")
        if args.update_manifest:
            chapter_id = chapter.get("chapter_id") or args.chapter or path.stem
            update_manifest_text_hash(manifest_path, chapter_id, serialized)
    return 2 if args.check and stats["unresolved_blocks"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
