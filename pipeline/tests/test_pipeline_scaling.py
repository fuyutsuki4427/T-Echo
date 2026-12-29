"""test_pipeline_scaling.py exercises publishing in temporary directories."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch

from pipeline import assemble_chapter as assembly, build_term_audio, config, tts_build
from pipeline.manifest_utils import compute_model_fingerprint, upsert_manifest_chapter, write_json


class PublishingTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for target, key in [(config, "CONTENT_DIR"), (assembly, "WORK_DIR"),
                            (tts_build, "WORK_DIR"), (build_term_audio, "WORK_DIR")]:
            change = patch.object(target, key, self.root)
            change.start()
            self.addCleanup(change.stop)
        self.book = config.get_book_content_dir()

    def test_manifest_build_order(self):
        entries = [("z", "c", 1), ("a", "c", 2), ("a", "b", 1), ("a", "a", 1)]
        results = []
        for name, steps in [("first", entries), ("reverse", reversed(entries))]:
            path = self.root / name
            for book, chapter, order in steps:
                upsert_manifest_chapter(path, dict(book_id=book, title_en=book, en_pdf=path),
                                        dict(chapter_id=chapter, order=order), {"speed": 1}, "v1")
            result = upsert_manifest_chapter(path, {"book_id": "a"},
                                             dict(chapter_id="c", order=2, title_zh="章"))
            self.assertEqual(result, json.loads(path.read_text(encoding="utf-8")))
            results.append(result)
        self.assertEqual(*results)
        a, z = result["books"]
        self.assertEqual([c["chapter_id"] for c in a["chapters"]], ["a", "b", "c"])
        self.assertEqual(a["chapters"][-1]["title_zh"], "章")
        self.assertEqual(z["chapters"], [dict(chapter_id="c", order=1)])
        self.assertEqual(result["voice"], {"speed": 1})
        self.assertEqual(result["content_version"], "v1")

    def test_chapter_preserves_published_vocab_url(self):
        path = self.root / "manifest.json"
        url = "books/a/vocab.json"
        upsert_manifest_chapter(path, dict(book_id="a", vocab_url=url), dict(chapter_id="c"))
        for cfg in [dict(book_id="a"), dict(book_id="a", vocab_url="stale")]:
            upsert_manifest_chapter(path, cfg, dict(chapter_id="c"))
            manifest = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(manifest["books"][0]["vocab_url"], url)

    def test_fingerprint_and_caches(self):
        model, voices = self.root / "model", self.root / "voices"

        def fingerprint():
            return compute_model_fingerprint(model, voices)

        missing = fingerprint()
        model.write_bytes(bytes(400000))
        voices.write_bytes(b"voice")
        before = fingerprint()
        self.assertNotEqual(missing, before)
        self.assertEqual(before, fingerprint())
        for offset in (0, 200000, 399999):
            with model.open("r+b") as stream:
                stream.seek(offset)
                stream.write(b"x")
            self.assertNotEqual(before, fingerprint())
            before = fingerprint()
        voices.write_bytes(b"other")
        self.assertNotEqual(before, fingerprint())
        for builder in (tts_build, build_term_audio):
            args = ("hello", "a", "en", 1)
            self.assertNotEqual(builder.cache_key(*args, before), builder.cache_key(*args, fingerprint()))

    def test_glossary(self):
        path = self.book / "terms.json"
        audio = dict(start_ms=10, end_ms=20)
        write_json(path, dict(terms_audio_url="old", terms=[
            dict(id="term_pto", en="PTO", audio=audio),
            dict(id="old_id", en="pressure PLATE", audio=audio),
        ]))
        write_json(self.root / "terms_raw.json", [
            dict(en="Test item", zh="测试", pages=[175, 176]),
            dict(en="Test-item", zh="测试", pages=[]),
        ])
        with patch.dict(config.CHAPTERS, ch07=dict(en_book_page_start=176, en_book_page_end=200)):
            with patch("builtins.print") as log:
                assembly.build_terms_json()
            self.assertIn("slug collision", str(log.call_args_list))
        data = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(data["terms_audio_url"], "old")
        terms = {t["id"]: t for t in data["terms"]}
        self.assertEqual(terms["term_test_item"]["chapter_ids"], ["ch06", "ch07"])
        self.assertEqual(terms["term_pto"]["audio"], audio)
        self.assertEqual(terms["term_pressure_plate"]["audio"], audio)
        self.assertEqual(terms["term_pressure_plate"]["aliases"], ["pressure plate"])
        self.assertNotIn("pressure plate", terms["term_throw_out_bearing"]["aliases"])
        self.assertEqual(assembly.match_block_terms(dict(type="paragraph", en="Pressure plate"),
                                                  data["terms"]), ["term_pressure_plate"])

    def test_sections(self):
        state = {}
        block = dict(section_hint="tractor implement controls", type="heading")
        self.assertEqual(assembly.assign_ch06_section(block, state), "ch06_s03")
        block["en"] = "Power Takeoff"
        self.assertEqual(assembly.assign_ch06_section(block, state), "ch06_s04")
        with self.assertRaisesRegex(ValueError, "section_hint"):
            assembly.assign_ch06_section(dict(section_hint="unknown"), state)

    def test_another_book(self):
        cfg = dict(order=1, title_en="Tools", title_zh="工具", page_range_en="1-2",
                   sections=[("s", "Tools", "工具")], section_hint_map={"start": "s"})
        with patch.dict(config.BOOKS, other=dict(book_id="other", chapters={"c": cfg})):
            for i in [10, 2, 1, 3, 4, 5, 6, 7, 8, 9]:
                write_json(self.root / "c" / f"slice_{i}.json", [
                    dict(section_hint="Start", type="heading", en=str(i),
                         source_page_en=1, source_page_zh=1)])
            assembly.assemble_chapter("c", "other")
            path = config.get_book_content_dir("other") / "chapters" / "c.json"
            data = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual([b["en"] for b in data["blocks"]], [str(i) for i in range(1, 11)])
            self.assertEqual(data["sections"][0]["first_block_id"], "c_b001")
            # Removing a middle slice must fail instead of silently publishing an incomplete chapter
            (self.root / "c" / "slice_2.json").unlink()
            with self.assertRaisesRegex(FileNotFoundError, "slice_2.json"):
                assembly.assemble_chapter("c", "other")

    def test_audio_publication(self):
        audio = self.book / "audio"
        audio.mkdir(parents=True)
        old = audio / "ch06_s01.12345678.m4a"
        old.write_bytes(b"original")
        chapter = self.book / "chapters" / "ch06.json"
        section = dict(section_id="ch06_s01", title_en="A", title_zh="甲", audio_url=old.name)
        write_json(chapter, dict(order=6, title_en="A", title_zh="甲", sections=[section],
                                 blocks=[dict(type="paragraph", en="Go.", section_id="ch06_s01")]))
        terms = self.book / "terms.json"
        sprite = audio / "terms_pronunciation.12345678.m4a"
        sprite.write_bytes(b"original")
        write_json(terms, dict(terms_audio_url=sprite.name, terms=[dict(en="Go", zh="走")]))

        def encode(command, check):
            Path(command[-1]).write_bytes(b"new")

        modules = {name: MagicMock() for name in ("numpy", "soundfile", "kokoro_onnx")}
        modules["kokoro_onnx"].Kokoro.return_value.create.return_value = ([1], 24000)
        with patch.dict("sys.modules", modules), patch("subprocess.run", side_effect=encode):
            with patch.object(tts_build, "upsert_manifest_chapter", side_effect=OSError):
                with self.assertRaises(OSError):
                    tts_build.build_chapter_audio("ch06")
            self.assertEqual(old.read_bytes(), b"original")
            with patch.object(build_term_audio, "write_json", side_effect=OSError):
                with self.assertRaises(OSError):
                    build_term_audio.build_term_audio()
            self.assertEqual(sprite.read_bytes(), b"original")
            build_term_audio.build_term_audio(keep_old_audio=True)
            self.assertTrue(sprite.exists())
            write_json(chapter, dict(order=6, title_en="A", title_zh="甲", sections=[section],
                                     blocks=[dict(type="paragraph", en="Go.", section_id="ch06_s01")]))
            entry = tts_build.build_chapter_audio("ch06")
            self.assertFalse(old.exists())
            self.assertEqual((self.root / entry["audio_sections"][0]["audio_url"]).read_bytes(), b"new")
