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
    "ch01": {
        "order": 1,
        "title_en": "Introduction",
        "title_zh": "简介",
        "en_pdf_start": 6,    # right half = book p.1 (cover)
        "en_pdf_end": 12,     # both halves = book p.12-13 (John Deere 2440 cutaway)
        "en_first_half": "right",
        "en_last_half": "both",
        "en_book_page_start": 1,
        "en_book_page_end": 13,
        "page_range_en": "1-13",
        "expected_slices": 3,
        "sections": [
            ("ch01_s01", "Introduction & Tractor Evolution", "概述与拖拉机发展历程"),
            ("ch01_s02", "Tractor Types & Basic Operation", "拖拉机类型与基本工作原理"),
        ],
        "section_hint_map": {
            "introduction": "ch01_s01",
            "tractor design progress": "ch01_s01",
            "tractor evolution": "ch01_s01",
            "tractor types": "ch01_s02",
            "two-wheel-drive tractors": "ch01_s02",
            "two-wheel drive tractors": "ch01_s02",
            "four-wheel-drive tractors": "ch01_s02",
            "four-wheel drive tractors": "ch01_s02",
            "basic tractor operation": "ch01_s02",
            "summary": "ch01_s02",
            "chapter summary": "ch01_s02",
            "quiz": "ch01_s02",
            "chapter quiz": "ch01_s02",
        },
        "zh_pdf_start": 6,
        "zh_pdf_end": 18,
    },
    "ch02": {
        "order": 2,
        "title_en": "Engines",
        "title_zh": "发动机",
        "en_pdf_start": 13,   # right half = book p.15 (cover)
        "en_pdf_end": 43,     # both halves = book p.66-67 (summary & quiz)
        "en_first_half": "right",
        "en_last_half": "both",
        "en_book_page_start": 15,
        "en_book_page_end": 67,
        "page_range_en": "15-67",
        "expected_slices": 11,
        "sections": [
            ("ch02_s01", "Introduction, Engine Types & Output", "概述、发动机类型与动力输出"),
            ("ch02_s02", "Internal Parts & Power Development", "发动机内部构件与做功原理"),
            ("ch02_s03", "Air-Intake & Exhaust Systems", "进气与排气系统"),
            ("ch02_s04", "Fuel Systems: Gasoline & LP-Gas", "燃油系统：汽油与液化石油气"),
            ("ch02_s05", "Fuel Systems: Diesel", "燃油系统：柴油"),
            ("ch02_s06", "Engine Lubricating Systems", "发动机润滑系统"),
            ("ch02_s07", "Cooling Systems", "冷却系统"),
            ("ch02_s08", "Electrical Systems, Summary & Quiz", "电气系统、总结与章节测验"),
        ],
        "section_hint_map": {
            "introduction": "ch02_s01",
            "engine types": "ch02_s01",
            "engine output": "ch02_s01",
            "internal engine parts": "ch02_s02",
            "how engine power is developed": "ch02_s02",
            "engine air-intake and exhaust systems": "ch02_s03",
            "air-intake systems": "ch02_s03",
            "air intake systems": "ch02_s03",
            "air-intake and exhaust systems": "ch02_s03",
            "exhaust systems": "ch02_s03",
            "fuel systems": "ch02_s04",
            "gasoline fuel systems": "ch02_s04",
            "gasoline systems": "ch02_s04",
            "lp-gas fuel systems": "ch02_s04",
            "lp-gas systems": "ch02_s04",
            "diesel fuel systems": "ch02_s05",
            "diesel systems": "ch02_s05",
            "engine lubricating systems": "ch02_s06",
            "lubricating systems": "ch02_s06",
            "lubrication systems": "ch02_s06",
            "cooling systems": "ch02_s07",
            "electrical systems": "ch02_s08",
            "charging circuit": "ch02_s08",
            "starting circuit": "ch02_s08",
            "ignition circuit": "ch02_s08",
            "accessory circuit": "ch02_s08",
            "summary": "ch02_s08",
            "chapter summary": "ch02_s08",
            "quiz": "ch02_s08",
            "chapter quiz": "ch02_s08",
            "chapter 2 quiz": "ch02_s08",
        },
        "zh_pdf_start": 19,
        "zh_pdf_end": 71,
    },
    "ch03": {
        "order": 3,
        "title_en": "Power Trains",
        "title_zh": "传动系",
        "en_pdf_start": 44,   # single = book p.69 (cover)
        "en_pdf_end": 66,     # single = book p.95 (summary & quiz)
        "en_first_half": "both",
        "en_last_half": "both",
        "en_skip_book_pages": [79],  # p.79 (Fig. 21 & Fig. 22 only, no body text) missing in EN scan
        "en_book_page_start": 69,
        "en_book_page_end": 95,
        "page_range_en": "69-95",
        "expected_slices": 6,
        "sections": [
            ("ch03_s01", "Introduction & Clutches", "概述与离合器"),
            ("ch03_s02", "Mechanical & Hydraulic-Assist Transmissions", "机械变速箱与液压辅助变速箱"),
            ("ch03_s03", "Hydraulic-Drive Power Trains & Differentials", "液压驱动传动系与差速器"),
            ("ch03_s04", "Final Drives & Power Takeoff", "最终传动与动力输出"),
            ("ch03_s05", "Lubrication, Summary & Quiz", "传动系润滑、总结与章节测验"),
        ],
        "section_hint_map": {
            "introduction": "ch03_s01",
            "mechanical-drive power trains": "ch03_s01",
            "mechanical drive power trains": "ch03_s01",
            "clutches": "ch03_s01",
            "mechanical transmissions": "ch03_s02",
            "hydraulic-assist transmissions": "ch03_s02",
            "hydraulic assist transmissions": "ch03_s02",
            "hydraulic-drive power trains": "ch03_s03",
            "hydraulic drive power trains": "ch03_s03",
            "differentials": "ch03_s03",
            "final drives": "ch03_s04",
            "power takeoff": "ch03_s04",
            "pto": "ch03_s04",
            "pto drives": "ch03_s04",
            "belt drives": "ch03_s04",
            "lubrication of power trains": "ch03_s05",
            "gear oils": "ch03_s05",
            "transmission hydraulic fluids": "ch03_s05",
            "summary": "ch03_s05",
            "chapter summary": "ch03_s05",
            "quiz": "ch03_s05",
            "chapter quiz": "ch03_s05",
            "chapter 3 quiz": "ch03_s05",
        },
        "zh_pdf_start": 72,
        "zh_pdf_end": 98,
    },
    "ch04": {
        "order": 4,
        "title_en": "Hydraulics",
        "title_zh": "液压系统",
        "en_pdf_start": 67,   # single = book p.97 (cover)
        "en_pdf_end": 82,     # both halves = book p.118-119 (summary & quiz)
        "en_first_half": "both",
        "en_last_half": "both",
        "en_book_page_start": 97,
        "en_book_page_end": 119,
        "page_range_en": "97-119",
        "expected_slices": 5,
        "sections": [
            ("ch04_s01", "Introduction & Hydraulic System Types", "概述与液压系统类型"),
            ("ch04_s02", "Hydraulic Pumps & Reservoirs", "液压泵与油箱"),
            ("ch04_s03", "Valves, Fluid & System Cleanliness", "液压阀、液压油与系统清洁"),
            ("ch04_s04", "Cylinders, Motors, Summary & Quiz", "液压油缸、液压马达、总结与测验"),
        ],
        "section_hint_map": {
            "introduction": "ch04_s01",
            "power-delivery methods": "ch04_s01",
            "heat means power loss": "ch04_s01",
            "types of hydraulic systems": "ch04_s01",
            "open-center hydraulic system": "ch04_s01",
            "open-center hydraulic systems": "ch04_s01",
            "closed-center hydraulic system": "ch04_s01",
            "closed-center hydraulic systems": "ch04_s01",
            "hydraulic system components": "ch04_s02",
            "hydraulic pumps": "ch04_s02",
            "pumps": "ch04_s02",
            "reservoirs": "ch04_s02",
            "hydraulic reservoirs": "ch04_s02",
            "hydraulic valves": "ch04_s03",
            "valves": "ch04_s03",
            "valves in hydraulic systems": "ch04_s03",
            "hydraulic fluid": "ch04_s03",
            "hydraulic fluids": "ch04_s03",
            "hydraulic lines": "ch04_s03",
            "coolers": "ch04_s03",
            "filters": "ch04_s03",
            "cleanliness": "ch04_s03",
            "hydraulic cleanliness": "ch04_s03",
            "system cleanliness": "ch04_s03",
            "hydraulic cylinders": "ch04_s04",
            "remote hydraulic cylinders": "ch04_s04",
            "hydraulic motors": "ch04_s04",
            "summary": "ch04_s04",
            "chapter summary": "ch04_s04",
            "quiz": "ch04_s04",
            "chapter quiz": "ch04_s04",
            "chapter 4 quiz": "ch04_s04",
        },
        "zh_pdf_start": 99,
        "zh_pdf_end": 121,
    },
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
