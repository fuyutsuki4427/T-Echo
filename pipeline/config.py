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

# Verified chapter ranges (1-indexed PDF pages)
CHAPTERS = {
    "ch05": {
        "order": 5,
        "title_en": "Other Components",
        "title_zh": "其他组件",
        "en_pdf_start": 83,   # right half = book p.121 (cover)
        "en_pdf_end": 98,     # left half = book p.150 (summary & quiz)
        "en_first_half": "right",
        "en_last_half": "left",
        "en_book_page_start": 121,
        "en_book_page_end": 150,
        "page_range_en": "121-150",
        "expected_slices": 6,
        "sections": [
            ("ch05_s01", "Introduction & Steering Systems", "概述与转向系统"),
            ("ch05_s02", "Brakes & Drawbars", "制动系统与牵引杆"),
            ("ch05_s03", "Hitches", "悬挂与挂接装置"),
            ("ch05_s04", "Tread Width, Wheels & Tires", "轮距、车轮与轮胎"),
            ("ch05_s05", "Tractor Weight & Dual Rear Tires", "拖拉机配重与后轮双胎"),
            ("ch05_s06", "Operator Protection, Summary & Quiz", "操作者防护、总结与章节测验"),
        ],
        "section_hint_map": {
            "introduction": "ch05_s01",
            "steering": "ch05_s01",
            "steering systems": "ch05_s01",
            "manual steering": "ch05_s01",
            "power steering": "ch05_s01",
            "brakes": "ch05_s02",
            "brake systems": "ch05_s02",
            "drawbars and hitches": "ch05_s02",
            "drawbars": "ch05_s02",
            "hitches": "ch05_s03",
            "hitch functions": "ch05_s03",
            "hitch attachments": "ch05_s03",
            "tread width, wheels, and tires": "ch05_s04",
            "tread width, wheels and tires": "ch05_s04",
            "wheels and tires": "ch05_s04",
            "wheels": "ch05_s04",
            "tires": "ch05_s04",
            "tractor weight": "ch05_s05",
            "ballast": "ch05_s05",
            "rear weight": "ch05_s05",
            "front weight": "ch05_s05",
            "dual rear tires": "ch05_s05",
            "operator protection": "ch05_s06",
            "operator protection and comfort items": "ch05_s06",
            "operator's enclosures": "ch05_s06",
            "enclosures": "ch05_s06",
            "summary": "ch05_s06",
            "chapter summary": "ch05_s06",
            "quiz": "ch05_s06",
            "chapter quiz": "ch05_s06",
            "chapter 5 quiz": "ch05_s06",
        },
        "zh_pdf_start": 122,  # cover page
        "zh_pdf_end": 151,    # quiz end
    },
    "ch06": {
        "order": 6,
        "title_en": "Controls and Instruments",
        "title_zh": "操纵机构及仪表装置",
        "en_pdf_start": 98,   # right half = book p.151
        "en_pdf_end": 110,    # both halves = book p.174-175
        "en_first_half": "right",
        "en_last_half": "both",
        "en_book_page_start": 151,
        "en_book_page_end": 175,
        "page_range_en": "151-175",
        "expected_slices": 4,
        "sections": [
            ("ch06_s01", "Introduction & Instruments", "概述与仪表装置"),
            ("ch06_s02", "Tractor Movement Controls", "拖拉机行走操纵"),
            ("ch06_s03", "Implement Controls: Hydraulics", "机具操纵：液压控制"),
            ("ch06_s04", "PTO & Cab Controls", "动力输出与驾驶室其他操纵"),
            ("ch06_s05", "Starting & Stopping the Engine", "启动与停机操作"),
            ("ch06_s06", "Driving, Summary & Quiz", "驾驶换挡、总结与章节测验"),
        ],
        "section_hint_map": {
            "introduction": "ch06_s01",
            "instruments": "ch06_s01",
            "tractor movement controls": "ch06_s02",
            "tractor implement controls": "ch06_s03",
            "miscellaneous tractor controls": "ch06_s04",
            "starting the tractor engine": "ch06_s05",
            "stopping the tractor engine": "ch06_s05",
            "driving the tractor": "ch06_s06",
            "driving": "ch06_s06",
            "shifting gears": "ch06_s06",
            "summary": "ch06_s06",
            "chapter summary": "ch06_s06",
            "quiz": "ch06_s06",
            "chapter quiz": "ch06_s06",
            "chapter 6 quiz": "ch06_s06",
        },
        "zh_pdf_start": 152,  # cover page
        "zh_pdf_end": 176,    # quiz end
    }
}

BOOKS = {
    BOOK_ID: {
        "book_id": BOOK_ID,
        "title_en": "FMO: Tractors",
        "title_zh": "FMO 拖拉机操作手册",
        "subtitle": "Fundamentals of Machine Operation · FMO-10102B",
        "en_pdf": EN_PDF_PATH,
        "zh_pdf": ZH_PDF_PATH,
        "chapters": CHAPTERS,
    }
}


def get_book_config(book_id=BOOK_ID):
    return BOOKS[book_id]


def get_chapter_config(chapter_id, book_id=BOOK_ID):
    return get_book_config(book_id)["chapters"][chapter_id]


def get_book_content_dir(book_id=BOOK_ID):
    get_book_config(book_id)
    return CONTENT_DIR / "books" / book_id
