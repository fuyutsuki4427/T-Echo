"""test_tts_normalize.py covers spoken text and display offsets."""
import unittest

from pipeline.tts_normalize import normalize_for_tts, split_sentences_with_offsets


class NormalizeTests(unittest.TestCase):
    def test_angles_and_temperatures(self):
        self.assertEqual(normalize_for_tts("90°, 45.5° and -10°"),
                         "90 degrees, 45.5 degrees and -10 degrees")
        self.assertEqual(normalize_for_tts("32°F or 0°C"), "32 degrees Fahrenheit or 0 degrees Celsius")

    def test_unicode_fractions(self):
        for symbol, alone, mixed in [("½", "one half", "1 and a half"),
                                     ("¼", "one quarter", "2 and a quarter"),
                                     ("¾", "three quarters", "3 and three quarters")]:
            self.assertEqual(normalize_for_tts(symbol + " inch"), alone + " inch")
            self.assertEqual(normalize_for_tts(mixed[0] + symbol + " inch"), mixed + " inch")

    def test_ascii_fractions(self):
        self.assertEqual(normalize_for_tts("1/4 1/8 3/8 5/8 7/8 540/1000"),
                         "one quarter one eighth three eighths five eighths seven eighths 540 or 1000")
        models = "X-1/4 3/8-A 11/40 2-1/4"
        self.assertEqual(normalize_for_tts(models), models)

    def test_quotes(self):
        for quoted in ["“Stop.”", "‘Stop.’"]:
            self.assertEqual(split_sentences_with_offsets(quoted + " Restart."), [
                dict(idx=0, text=quoted, char_start=0, char_end=7),
                dict(idx=1, text="Restart.", char_start=8, char_end=16),
            ])
