"""Offline vocabulary extraction and publishing tests."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch
import wave

from pipeline import build_vocab as vocab
from pipeline.manifest_utils import update_manifest_book_vocab_url, write_json


def phrase(en, **options):
    return dict(id="p:" + en.replace(" ", "_"), en=en, pos="phr.", zh="短语", **options)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


class VocabularyTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.book = self.root / "books" / "manual"
        self.manifest = self.root / "manifest.json"
        self.lexicon = self.root / "words.json"
        self.phrases = self.root / "phrases.json"
        self.output = self.book / "vocab.json"
        write_json(self.manifest, {"books": [{"book_id": "other"}, {"book_id": "manual"}]})
        write_json(self.lexicon, {})
        write_json(self.phrases, [])
        stub = patch.dict("sys.modules", {"espeakng_loader": None})
        stub.start()
        self.addCleanup(stub.stop)

    def chapter(self, en, items=None, name="ch01"):
        write_json(self.book / "chapters" / f"{name}.json", dict(
            chapter_id=name, blocks=[dict(block_id=name + "_b001", en=en, items_en=items)]))

    def words(self, names):
        write_json(self.lexicon, {w: dict(pos="n.", zh="词") for w in names.split()})

    def build(self, no_audio=True, **kwargs):
        data = vocab.build_vocab(book_id="manual", book_dir=self.book,
                                 manifest_path=self.manifest, work_dir=self.root,
                                 lexicon_path=self.lexicon, phrases_path=self.phrases,
                                 no_audio=no_audio, **kwargs)
        self.assertEqual(data, read(self.output))
        return data

    def test_contiguous_and_items(self):
        write_json(self.phrases, [
            phrase("of gear"), phrase("out of"), phrase("out of gear"),
            phrase("taper off", variants=["taper off", "tapers off"], note="逐渐减少"),
        ])
        self.chapter("Tapers  OFF out-of gear", ["none", "out of gear", "shout of gearing"])
        self.chapter("nothing", name="ch02")
        data = self.build()
        self.assertEqual(data["phrase_spans"], {"ch01_b001": {
            "en": [dict(entry_id="p:taper_off", spans=[[0, 11]]),
                   dict(entry_id="p:out_of_gear", spans=[[12, 23]])],
            "item:1": [dict(entry_id="p:out_of_gear", spans=[[0, 11]])],
        }})
        self.assertEqual([e["id"] for e in data["entries"]], ["p:out_of_gear", "p:taper_off"])
        self.assertEqual(data["entries"][1]["note"], "逐渐减少")
        self.assertNotIn("forms", data["entries"][0])
        self.assertNotIn("vocab_audio_url", data)
        self.assertEqual(read(self.manifest)["books"][1]["vocab_url"], "books/manual/vocab.json")

    def test_split_boundaries_and_particle_list(self):
        split = dict(verb_forms=["shut", "shuts"], particle=["off", "out of gear"], max_gap_words=4)
        write_json(self.phrases, [phrase("shut off", split=split)])
        items = ["Shut it. Turn off", "shuts Tom's engine-brake out of gear",
                 "Shut one two three four five off", "shut it officer",
                 "shut it, then off", "shut-off"]
        items.extend(f"shut it{ch} then off" for ch in "!?;:\n")
        self.chapter("shut the engine off immediately", items)
        fields = self.build()["phrase_spans"]["ch01_b001"]
        self.assertEqual(set(fields), {"en", "item:1", "item:5"})
        self.assertEqual(fields["en"], [dict(entry_id="p:shut_off", spans=[[0, 4], [16, 19]])])
        self.assertEqual([items[1][a:b] for a, b in fields["item:1"][0]["spans"]],
                         ["shuts", "out of gear"])
        self.assertEqual(fields["item:5"][0]["spans"], [[0, 8]])
        split.update(particle="off", allow_comma=True)
        write_json(self.phrases, [phrase("shut off", split=split)])
        self.assertEqual(set(self.build()["phrase_spans"]["ch01_b001"]), {"en", "item:4", "item:5"})

    def test_non_bmp_utf16_phrase_offsets(self):
        write_json(self.phrases, [phrase("shut off")])
        self.chapter("\U0001f527 Shut off")
        spans = self.build()["phrase_spans"]["ch01_b001"]["en"]
        # U+1F527 uses 2 UTF-16 code units + 1 space = start 3, "Shut off" len 8 -> [3, 11]
        self.assertEqual(spans, [dict(entry_id="p:shut_off", spans=[[3, 11]])])

    def test_word_resolution(self):
        self.words("bleed valve run tractor taper speed indicator fuel-pump pump stop "
                   "study knife leaf large big happy")
        lexicon = read(self.lexicon)
        lexicon["tractor"].update(forms=["TRACTORS"], ipa="/test/", note="说明")
        write_json(self.lexicon, lexicon)
        self.chapter("Bled valves running tractor's tapers running", ["speed-indicator fuel-pump"])
        self.chapter("Tractors bleed stopped studies studied knives leaves larger biggest happiest",
                     name="ch02")
        entries = self.build(check_coverage=True)["entries"]
        self.assertEqual([e["id"] for e in entries], sorted("w:" + w for w in lexicon if w != "pump"))
        words = {e["en"]: e for e in entries}
        for lemma, forms in {"bleed": ["bled"], "valve": ["valves"], "run": ["running"],
                             "tractor": ["tractor's", "tractors"], "taper": ["tapers"],
                             "study": ["studied", "studies"], "speed": []}.items():
            self.assertEqual(words[lemma]["forms"], forms)
        self.assertEqual(words["tractor"]["chapter_ids"], ["ch01", "ch02"])
        self.assertEqual(words["tractor"]["ipa"], "/test/")
        self.assertEqual(words["tractor"]["note"], "说明")
        self.assertNotIn("ipa", words["bleed"])
        self.assertNotIn("audio", words["tractor"])

    def test_coverage_cli(self):
        self.chapter("A valve leaks")
        args = ["build_vocab.py", "--book", "manual", "--no-audio", "--check-coverage",
                "--lexicon", str(self.lexicon), "--phrases", str(self.phrases), "--no-update-manifest"]
        with patch("sys.argv", args), patch.object(vocab.config, "get_book_content_dir", return_value=self.book):
            with patch("sys.stderr"), self.assertRaises(SystemExit) as error:
                vocab.main()
            self.assertNotEqual(error.exception.code, 0)
            self.assertFalse(self.output.exists())
            self.words("valve leak")
            vocab.main()
        self.assertEqual(len(read(self.output)["entries"]), 2)
        self.assertNotIn("vocab_url", read(self.manifest)["books"][1])

    def test_missing_manifest_or_book(self):
        before = self.manifest.read_bytes()
        self.assertFalse(update_manifest_book_vocab_url(self.manifest, "unknown", "url"))
        self.assertEqual(self.manifest.read_bytes(), before)
        self.manifest.unlink()
        self.assertFalse(update_manifest_book_vocab_url(self.manifest, "manual", "url"))
        self.assertFalse(self.manifest.exists())

    def test_audio_publish_cache_and_retention(self):
        self.chapter("Valves run")
        self.words("valve run")
        audio = self.book / "audio"
        audio.mkdir(parents=True)
        old = audio / "vocab_pronunciation.12345678.m4a"
        old.write_bytes(b"old")
        write_json(self.output, dict(vocab_audio_url=f"books/manual/audio/{old.name}"))
        model = MagicMock()
        create = model.Kokoro.return_value.create
        create.return_value = ([0.25] * 2400, 24000)
        payloads = iter([b"first", b"second"])

        def encode(command, check):
            self.assertTrue(check)
            self.assertEqual(command[0], "ffmpeg")
            for key, value in {"-c:a": "aac", "-profile:a": "aac_low", "-b:a": "48k",
                               "-ac": "1", "-ar": "24000", "-movflags": "+faststart"}.items():
                self.assertEqual(command[command.index(key) + 1], value)
            with wave.open(command[command.index("-i") + 1]) as wav:
                self.assertEqual((wav.getnchannels(), wav.getframerate()), (1, 24000))
                self.assertEqual(wav.getnframes(), 800 * 24)
            Path(command[-1]).write_bytes(next(payloads))

        with patch.dict("sys.modules", {"kokoro_onnx": model}), patch("subprocess.run", side_effect=encode):
            first = self.build(no_audio=False)
            self.assertFalse(old.exists())
            digest = hashlib.sha256(b"first").hexdigest()[:8]
            url = f"books/manual/audio/vocab_pronunciation.{digest}.m4a"
            self.assertEqual(first["vocab_audio_url"], url)
            self.assertEqual((self.root / url).read_bytes(), b"first")
            self.assertEqual([e["audio"] for e in first["entries"]],
                             [dict(start_ms=120, end_ms=220), dict(start_ms=460, end_ms=560)])
            self.assertEqual(read(self.manifest)["books"], [
                dict(book_id="other"), dict(book_id="manual", vocab_url="books/manual/vocab.json")])
            second = self.build(no_audio=False, keep_old_audio=True)
            self.assertEqual((self.root / second["vocab_audio_url"]).read_bytes(), b"second")
            self.assertTrue((self.root / url).exists())
            self.assertEqual(create.call_count, 2)
            self.assertEqual(create.call_args.kwargs["speed"], 0.92)
            self.assertEqual(len(list((self.root / "vocab_wav_cache").glob("*.wav"))), 2)
        silent = self.build()
        self.assertNotIn("vocab_audio_url", silent)
        self.assertTrue(all("audio" not in entry for entry in silent["entries"]))
