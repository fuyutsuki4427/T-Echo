import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from pipeline import align_sentences as align


def block(name, texts, zh, kind="paragraph", **fields):
    sentences = [{"idx": i, "text": text} for i, text in enumerate(texts)]
    return dict(block_id=name, type=kind, zh=zh, audio={"sentences": sentences}, **fields)


def translations(b):
    return [s.get("zh") for s in b["audio"]["sentences"]]


class SentenceTests(unittest.TestCase):
    def test_split(self):
        split = align.split_zh_sentences
        self.assertEqual(split(" \n "), [])
        self.assertEqual(split(" 甲，乙。 ”丙！’）】 丁？》 尾；句 "),
                         ["甲，乙。", "”丙！’）】", "丁？》", "尾；句"])
        for closer in """”’）】》"')]""":
            with self.subTest(closer=closer):
                self.assertEqual(split(f"甲。{closer}乙"), [f"甲。{closer}", "乙"])

    def test_number(self):
        for text in ["1.", " 12.\n", "０."]:
            self.assertTrue(align.is_bare_number_sentence(text))
        for text in ["", "1", "1。", "1.2", "1. Go", "A.", "1)"]:
            self.assertFalse(align.is_bare_number_sentence(text))

    def test_preserve_exact_before_occurrence(self):
        old = [
            {"idx": 0, "text": "Go", "zh": "甲"},
            {"idx": 1, "text": "Go", "zh": "乙"},
            {"idx": 2, "text": " Go ", "zh": "丙"},
            {"idx": 3, "text": "1.", "zh": ""},
            {"idx": 4, "text": "Stop", "zh": None},
            {"idx": 5, "text": "Stop"},
            {"idx": 6, "text": "Stop", "zh": 7},
        ]
        b = block("p", [" Go", "Go", "Go", "Go", "New", "1.", "Stop"], "")
        new = b["audio"]["sentences"]
        new[0]["idx"] = 8
        new[1]["idx"] = 0
        self.assertEqual(align.preserve_sentence_zh(None, new), 0)
        self.assertEqual(align.preserve_sentence_zh(old, new), 4)
        self.assertEqual(translations(b), ["乙", "甲", "丙", None, None, "", None])
        self.assertNotIn("zh", new[-1])


class AlignmentTests(unittest.TestCase):
    def test_strategies_and_stats(self):
        single = block("s", ["Title"], " 标题。副标题！ ", "heading")
        exact = block("e", ["Go", "Stop"], "走！停。", "callout")
        override = block("o", ["1.", "Go"], "走。", "quiz")
        items = block("l", [" A ", "B"], "列表", "list",
                      items_en=["A", " B "], items_zh=["甲", "乙"])
        missing = block("m", ["A", "B"], None)
        chapter = {"blocks": [single, exact, override, items, missing, {},
                              {"audio": None}, {"audio": {}}, block("empty", [], "")]}
        result, stats = align.align_chapter_sentences(chapter, {"o": ["", "一、走。"]})
        self.assertIs(result, chapter)
        self.assertEqual(translations(single), ["标题。副标题！"])
        self.assertEqual(translations(exact), ["走！", "停。"])
        self.assertEqual(translations(override), ["", "一、走。"])
        self.assertEqual(translations(items), ["甲", "乙"])
        self.assertEqual(translations(missing), [None, None])
        self.assertEqual(stats, dict(total_audio_blocks=5, aligned_blocks=4,
                                     override_blocks=1, single_sentence_blocks=1,
                                     exact_split_blocks=1, list_blocks=1,
                                     unused_overrides=[], unexpected_empty_zh=[],
                                     unresolved_blocks=["m"], total_sentences=9,
                                     sentences_with_zh=7))

    def test_structured_override(self):
        b = block("x", [" 1.", "Go "], "", en=" 1. Go ")
        chapter = {"blocks": [b, {"block_id": "silent", "audio": None}]}
        override = dict(expected_en="1. Go", sentences_en=["1.", "Go"], zh=["", "走"])
        _, stats = align.align_chapter_sentences(chapter, {"x": override, "silent": [], "a": []})
        self.assertEqual(translations(b), ["", "走"])
        self.assertEqual(stats["unused_overrides"], ["a", "silent"])
        self.assertEqual(stats["unexpected_empty_zh"], [])
        for key, wrong in [("expected_en", "2. Go"), ("sentences_en", ["1.", "Stop"])]:
            with self.assertRaisesRegex(ValueError, key):
                align.align_chapter_sentences(chapter, {"x": {**override, key: wrong}})

    def test_override_length_and_priority(self):
        b = block("title", ["A"], None)
        chapter = {"blocks": [b]}
        with self.assertRaisesRegex(ValueError, "title.*1.*0"):
            align.align_chapter_sentences(chapter, {"title": []})
        with self.assertRaisesRegex(ValueError, "list of strings"):
            align.align_chapter_sentences(chapter, {"title": "甲"})  # type: ignore[dict-item]
        with self.assertRaisesRegex(ValueError, "list of strings"):
            align.align_chapter_sentences(chapter, {"title": [123]})  # type: ignore[list-item]
        align.align_chapter_sentences(chapter)
        self.assertEqual(translations(b), [""])
        align.align_chapter_sentences(chapter, {"title": ["甲"]})
        self.assertEqual(translations(b), ["甲"])

    def test_numbered_quiz(self):
        short = block("a", [" 12. ", "Q"], " 题。选？ ", "quiz")
        long = block("b", ["1.", "Q", "A"], "题？答。", "quiz")
        partial = block("c", ["2.", "Q", "A"], "题？", "quiz")
        _, stats = align.align_chapter_sentences({"blocks": [short, long, partial]})
        self.assertEqual(translations(short), ["", "题。选？"])
        self.assertEqual(translations(long), ["", "题？", "答。"])
        self.assertEqual(translations(partial), ["", None, None])
        self.assertEqual(stats["unresolved_blocks"], ["c"])
        self.assertEqual(stats["sentences_with_zh"], 6)

    def test_list_leads(self):
        for lead, zh, expected, unresolved in [
            (["Intro"], " 前。言。 ", ["前。言。"], []),
            (["Intro", "More"], "前。言。", ["前。", "言。"], []),
            (["Intro", "More"], "前言。", [None, None], ["l"]),
        ]:
            with self.subTest(lead=lead, zh=zh):
                b = block("l", lead + ["A"], zh, "list", items_en=["A"], items_zh=["甲"])
                _, stats = align.align_chapter_sentences({"blocks": [b]})
                self.assertEqual(translations(b), expected + ["甲"])
                self.assertEqual(stats["unresolved_blocks"], unresolved)
                self.assertEqual(stats["aligned_blocks"], int(not unresolved))

    def test_list_fallback(self):
        for en, zh in [(["X"], ["错"]), (["B"], []), ([], []), (["A", "B"], ["错"])]:
            with self.subTest(en=en, zh=zh):
                b = block("l", ["A", "B"], "甲。乙。", "list", items_en=en, items_zh=zh)
                _, stats = align.align_chapter_sentences({"blocks": [b]})
                self.assertEqual(translations(b), ["甲。", "乙。"])
                self.assertEqual(stats["exact_split_blocks"], 1)
        b = block("bad", ["1.", "A"], "甲。", "list", items_en=["1. A"], items_zh=["甲"])
        _, stats = align.align_chapter_sentences({"blocks": [b]})
        self.assertEqual(stats["unresolved_blocks"], ["bad"])
        self.assertEqual(translations(b), [None, None])


class FileTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.path = self.root / "sample.json"
        self.manifest = self.root / "manifest.json"
        self.original = {"books": [{"chapters": [{"chapter_id": "ch05", "text_hash": "old"}]},
                                   {"chapters": [{"chapter_id": "ch06", "order": 6}]}]}
        self.manifest.write_text(json.dumps(self.original), encoding="utf-8")

    def assert_hash(self, text):
        expected = "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]
        self.original["books"][1]["chapters"][0]["text_hash"] = expected
        self.assertEqual(json.loads(self.manifest.read_text(encoding="utf-8")), self.original)

    def test_manifest(self):
        update = align.update_manifest_text_hash
        self.assertFalse(update(self.root / "missing.json", "ch06", "章"))
        before = self.manifest.read_bytes()
        self.assertFalse(update(self.manifest, "absent", "章"))
        self.assertEqual(self.manifest.read_bytes(), before)
        self.assertTrue(update(self.manifest, "ch06", "章"))
        self.assert_hash("章")

    def cli(self, code, *args):
        run = subprocess.run([sys.executable, align.__file__, "--input", self.path, *args],
                             capture_output=True)
        self.assertEqual(run.returncode, code, run.stderr)
        return json.loads(run.stdout)

    def test_scoped_hash(self):
        for name, book in zip(["a", "b"], self.original["books"]):
            book["book_id"] = name
            book["chapters"][0]["chapter_id"] = "ch06"
        self.manifest.write_text(json.dumps(self.original), encoding="utf-8")
        self.assertFalse(align.update_manifest_text_hash(self.manifest, "ch06", "章", "missing"))
        self.assertTrue(align.update_manifest_text_hash(self.manifest, "ch06", "章", "b"))
        self.assert_hash("章")

    def test_input_defaults_to_configured_book(self):
        for book_id, book in zip(["other", align.BOOK_ID], self.original["books"]):
            book["book_id"] = book_id
            book["chapters"][0]["chapter_id"] = "ch06"
        self.manifest.write_text(json.dumps(self.original), encoding="utf-8")
        self.path.write_text(json.dumps(dict(chapter_id="ch06", blocks=[])), encoding="utf-8")
        self.cli(0, "--update-manifest")
        self.assert_hash(self.path.read_text(encoding="utf-8"))

    def test_check_override_issues(self):
        self.path.write_text(json.dumps({"blocks": [block("x", ["Go"], "走")]}), encoding="utf-8")
        overrides = self.root / "overrides.json"
        for data, key, expected in [({"y": [""]}, "unused_overrides", ["y"]),
                                    ({"x": [""]}, "unexpected_empty_zh", ["x"]),
                                    ({"x": ["   "]}, "unexpected_empty_zh", ["x"])]:
            overrides.write_text(json.dumps(data), encoding="utf-8")
            stats = self.cli(2, "--check", "--overrides", overrides)
            self.assertEqual(stats[key], expected)
            self.assertEqual(stats["unresolved_blocks"], [])

    def test_cli(self):
        chapter = {"chapter_id": "ch06", "blocks": [block("x", ["A", "B"], "甲乙。")]}
        self.path.write_text(json.dumps(chapter), encoding="utf-8")
        before = self.path.read_bytes(), self.manifest.read_bytes()
        for mode, code in [("--dry-run", 0), ("--check", 2)]:
            stats = self.cli(code, mode, "--update-manifest")
            self.assertEqual(stats["unresolved_blocks"], ["x"])
        overrides = self.root / "overrides.json"
        overrides.write_text('{"x":["甲","乙"]}', encoding="utf-8")
        args = ("--overrides", overrides, "--update-manifest")
        self.assertEqual(self.cli(0, "--check", *args)["override_blocks"], 1)
        self.assertEqual(before, (self.path.read_bytes(), self.manifest.read_bytes()))
        self.cli(0, "--chapter", "ch06", *args)
        text = self.path.read_text(encoding="utf-8")
        self.assertEqual(translations(json.loads(text)["blocks"][0]), ["甲", "乙"])
        self.assert_hash(text)
