"""Shared publishing and audio cache helpers."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile


def atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = NamedTemporaryFile(dir=path.parent, delete=False)
    staged = Path(tmp.name)
    try:
        with tmp:
            tmp.write(data)
        staged.replace(path)
    finally:
        staged.unlink(missing_ok=True)


def write_json(path: Path, data: dict | list) -> None:
    atomic_write(path, json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8"))


def upsert_manifest_chapter(manifest_path: Path, book_cfg: dict, chapter_entry: dict,
                            voice: dict | None = None, content_version: str | None = None) -> dict:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    manifest.setdefault("schema_version", 1)
    if voice is not None:
        manifest["voice"] = voice
    if content_version is not None:
        manifest["content_version"] = content_version
    books = manifest.setdefault("books", [])
    book_id = book_cfg["book_id"]
    book = next((b for b in books if b["book_id"] == book_id), None)
    if book is None:
        book = {"book_id": book_id}
        books.append(book)
    for key in ("title_en", "title_zh", "subtitle", "terms_url"):
        if key in book_cfg:
            book[key] = book_cfg[key]
    book.setdefault("terms_url", f"books/{book_id}/terms.json")
    if "vocab_url" in book_cfg:
        book.setdefault("vocab_url", book_cfg["vocab_url"])
    chapters = [c for c in book.get("chapters", []) if c["chapter_id"] != chapter_entry["chapter_id"]]
    chapters.append(chapter_entry)
    book["chapters"] = sorted(chapters, key=lambda c: (c.get("order", 0), c["chapter_id"]))
    books.sort(key=lambda b: b["book_id"])
    write_json(manifest_path, manifest)
    return manifest


def update_manifest_book_vocab_url(manifest_path: Path, book_id: str, vocab_url: str) -> bool:
    if not manifest_path.is_file():
        return False
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for book in manifest.get("books", []):
        if book.get("book_id") == book_id:
            book["vocab_url"] = vocab_url
            write_json(manifest_path, manifest)
            return True
    return False


def update_manifest_chapter_hash(manifest_path: Path, chapter_id: str, chapter_json_str: str,
                                 book_id: str | None = None) -> bool:
    if not manifest_path.is_file():
        return False
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for book in manifest.get("books", []):
        if book_id is not None and book.get("book_id") != book_id:
            continue
        for entry in book.get("chapters", []):
            if entry.get("chapter_id") == chapter_id:
                digest = hashlib.sha256(chapter_json_str.encode("utf-8")).hexdigest()
                entry["text_hash"] = f"sha256:{digest[:16]}"
                write_json(manifest_path, manifest)
                return True
    return False


def compute_model_fingerprint(model_path: Path, voices_path: Path) -> str:
    digest = hashlib.sha256()
    chunk = 65536
    for path in (model_path, voices_path):
        try:
            size = path.stat().st_size
            with path.open("rb") as stream:
                digest.update(size.to_bytes(8, "big"))
                if size < 4 * chunk:
                    digest.update(stream.read())
                else:
                    for offset in (0, (size - chunk) // 2, size - chunk):
                        stream.seek(offset)
                        digest.update(stream.read(chunk))
        except FileNotFoundError:
            digest.update(b"missing!")
    return digest.hexdigest()[:12]


def cache_key(text: str, voice: str, lang: str, speed: float, fingerprint: str,
              kind: str = "chapter") -> str:
    payload = json.dumps([kind, fingerprint, voice, lang, speed, text])
    return hashlib.sha256(payload.encode()).hexdigest()[:20]


def remove_superseded(audio_dir: Path, previous: set[str], current: set[str]) -> None:
    for name in previous - current:
        if Path(name).name == name and re.fullmatch(r".+\.[0-9a-f]{8}\.m4a", name):
            (audio_dir / name).unlink(missing_ok=True)
