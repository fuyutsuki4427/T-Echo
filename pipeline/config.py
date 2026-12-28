from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
PIPELINE_DIR = ROOT_DIR / "pipeline"
WORK_DIR = PIPELINE_DIR / "work"
CONTENT_DIR = ROOT_DIR / "content"
BOOK_ID = "fmo_tractor"
BOOK_CONTENT_DIR = CONTENT_DIR / "books" / BOOK_ID

EN_PDF_PATH = ROOT_DIR / "FMO-Tractor(1).pdf"
ZH_PDF_PATH = ROOT_DIR / "FMO-拖拉机_11.19(1).pdf"

KOKORO_DIR = ROOT_DIR / "kokoro_demo"
KOKORO_PYTHON = KOKORO_DIR / ".venv" / "Scripts" / "python.exe"
KOKORO_MODEL = KOKORO_DIR / "models" / "kokoro-v1.0.onnx"
KOKORO_VOICES = KOKORO_DIR / "models" / "voices-v1.0.bin"

DEFAULT_VOICE = "af_heart"
DEFAULT_LANG = "en-us"
DEFAULT_SPEED = 0.95

# Chapter 6 exact verified ranges (1-indexed PDF pages)
CHAPTERS = {
    "ch06": {
        "order": 6,
        "title_en": "Controls and Instruments",
        "title_zh": "操纵机构及仪表装置",
        "en_pdf_start": 98,   # right half = book p.151
        "en_pdf_end": 110,    # both halves = book p.174-175
        "en_first_half": "right",
        "en_last_half": "both",
        "en_book_page_start": 151,
        "zh_pdf_start": 152,  # cover page
        "zh_pdf_end": 176,    # quiz end
    }
}
