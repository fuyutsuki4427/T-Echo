"""Assemble transcribed chapter slices and a book glossary."""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

if __package__:
    from .config import BOOK_ID, WORK_DIR, get_book_config, get_book_content_dir, get_chapter_config
    from .manifest_utils import write_json
else:
    from config import BOOK_ID, WORK_DIR, get_book_config, get_book_content_dir, get_chapter_config
    from manifest_utils import write_json

CH06_SECTIONS = get_chapter_config("ch06")["sections"]

# High-value Chapter 6 technical terms (curated engineering Chinese + brief notes)
CURATED_CH06_TERMS: list[dict] = [
    {
        "id": "term_pto",
        "en": "Power Takeoff (PTO)",
        "zh": "动力输出轴（PTO）",
        "aliases": ["PTO", "power takeoff", "PTO shaft"],
        "pages": [90, 93, 128, 129, 150, 155, 165, 166, 167, 168],
        "chapter_ids": ["ch05", "ch06"],
        "note": "将发动机动力传递至农机具的输出轴，常见标准转速 540 / 1000 rpm。",
    },
    {
        "id": "term_rockshaft",
        "en": "Rockshaft",
        "zh": "提升轴（摇臂轴）",
        "aliases": ["rockshaft", "rockshaft control lever", "rockshaft selector"],
        "pages": [130, 131, 133, 135, 153, 155, 163, 164],
        "chapter_ids": ["ch05", "ch06"],
        "note": "三点悬挂液压提升机构的主轴，用于升降机具并传递牵引力/深度控制。",
    },
    {
        "id": "term_inching_pedal",
        "en": "Inching Pedal",
        "zh": "微动踏板",
        "aliases": ["inching pedal"],
        "pages": [153, 158, 173],
        "chapter_ids": ["ch06"],
        "note": "液压助力/动力换挡拖拉机上替代传统离合器踏板的控制踏板，用于精准挂接机具、紧急停车及低速微移。",
    },
    {
        "id": "term_differential_lock",
        "en": "Differential Lock",
        "zh": "差速锁",
        "aliases": ["differential lock", "differential lock pedal"],
        "pages": [153, 160],
        "chapter_ids": ["ch06"],
        "note": "锁止差速器使左右驱动轮同步转动以防止单侧打滑，转弯时严禁接合。",
    },
    {
        "id": "term_tachometer",
        "en": "Tachometer",
        "zh": "转速表",
        "aliases": ["tachometer"],
        "pages": [153, 154, 155],
        "chapter_ids": ["ch06"],
        "note": "指示发动机每分钟转数（rpm），通常标有 540 / 1000 rpm 的 PTO 标准转速刻度线。",
    },
    {
        "id": "term_speedometer",
        "en": "Speedometer",
        "zh": "车速表",
        "aliases": ["speedometer"],
        "pages": [154, 155],
        "chapter_ids": ["ch06"],
        "note": "以 mph 或 kph 指示拖拉机前进速度，播种、喷药和施肥作业中尤为重要。",
    },
    {
        "id": "term_air_restriction_indicator",
        "en": "Air Restriction Indicator",
        "zh": "空气滤清器阻塞指示器",
        "aliases": ["air restriction indicator"],
        "pages": [153, 154, 155],
        "chapter_ids": ["ch06"],
        "note": "监测进气阻力，当主空滤或预滤器堵塞时发出红色指示带或灯光警示。",
    },
    {
        "id": "term_weight_transfer",
        "en": "Weight Transfer",
        "zh": "重量转移",
        "aliases": ["weight transfer", "weight transfer pressure gauge"],
        "pages": [132, 137, 138, 139, 150, 155, 164],
        "chapter_ids": ["ch05", "ch06"],
        "note": "通过悬挂机构将部分机具与前桥重量转移至后驱动轮，以增大附着牵引力。",
    },
    {
        "id": "term_draft_control",
        "en": "Automatic Draft Control",
        "zh": "自动牵引力控制（力调节）",
        "aliases": ["draft control", "draft response", "automatic draft control"],
        "pages": [133, 134, 135, 163, 164],
        "chapter_ids": ["ch05", "ch06"],
        "note": "根据土壤阻力和耕深变化自动微调机具高度，使拖拉机保持相对恒定的牵引负荷。",
    },
    {
        "id": "term_remote_cylinder",
        "en": "Remote Hydraulic Cylinder",
        "zh": "远程液压油缸",
        "aliases": ["remote cylinder", "remote cylinders", "remote controls", "remote hydraulic"],
        "pages": [153, 163, 164, 165],
        "chapter_ids": ["ch06"],
        "note": "通过拖拉机远程液压输出口驱动农机具上的外置液压油缸。",
    },
    {
        "id": "term_slip_clutch",
        "en": "Slip Clutch",
        "zh": "安全摩擦离合器（打滑离合器）",
        "aliases": ["slip clutch"],
        "pages": [167],
        "chapter_ids": ["ch06"],
        "note": "农机具过载时打滑脱开以保护传动系，严禁在摩擦片上沾染机油或润滑脂。",
    },
    {
        "id": "term_universal_joint",
        "en": "Universal Joint",
        "zh": "万向节",
        "aliases": ["universal joint", "universal joints"],
        "pages": [167, 168],
        "chapter_ids": ["ch06"],
        "note": "PTO 传动轴两端连接叉必须保持相位对齐，否则旋转部件将以不均匀速度运转。",
    },
    {
        "id": "term_two_stage_clutch",
        "en": "Two-Stage Clutch",
        "zh": "双作用离合器（两级离合器）",
        "aliases": ["two stage clutch", "two-stage clutch"],
        "pages": [166],
        "chapter_ids": ["ch06"],
        "note": "踩下一半仅切断行走动力而保持 PTO 旋转，踩到底则同时切断行走与 PTO 动力。",
    },
    {
        "id": "term_independent_pto",
        "en": "Independent PTO",
        "zh": "独立式动力输出",
        "aliases": ["independent PTO"],
        "pages": [166],
        "chapter_ids": ["ch06"],
        "note": "由独立于行走离合器的专用离合器控制，可在不停车、不踩行走离合器的情况下随时接合或分离 PTO。",
    },
    {
        "id": "term_range_selector",
        "en": "Range Selector",
        "zh": "区段选择杆（副变速杆）",
        "aliases": ["range selector", "range selector lever", "speed range"],
        "pages": [158, 171, 172],
        "chapter_ids": ["ch06"],
        "note": "选择变速箱的速度区段（高/低/倒挡区），多数区段齿轮无同步器，切换前须停车。",
    },
    {
        "id": "term_high_low_shift",
        "en": "High-Low Shift",
        "zh": "高低挡动力切换机构",
        "aliases": ["high-low shifter", "high-low shift"],
        "pages": [158, 159, 174],
        "chapter_ids": ["ch06"],
        "note": "可在行进中免踩离合器液压切换高低挡；需用发动机制动时应换至“高（high）”挡位。",
    },
    {
        "id": "term_synchronized_transmission",
        "en": "Synchronized Transmission",
        "zh": "同步器变速箱",
        "aliases": ["synchronized transmission", "synchronizer"],
        "pages": [158, 172, 173],
        "chapter_ids": ["ch06"],
        "note": "允许拖拉机行驶中踩下离合器平顺换挡，避免齿轮撞击。",
    },
    {
        "id": "term_choke",
        "en": "Choke",
        "zh": "阻风门",
        "aliases": ["choke", "chokes", "choke control"],
        "pages": [156, 161, 169],
        "chapter_ids": ["ch06"],
        "note": "汽油和液化石油气发动机冷启动时用于加浓混合气，热机后应逐渐推回。",
    },
    {
        "id": "term_glow_plugs",
        "en": "Glow Plugs",
        "zh": "预热塞（电热塞）",
        "aliases": ["glow plugs", "glow plug"],
        "pages": [169],
        "chapter_ids": ["ch06"],
        "note": "柴油机低温启动辅助装置，通电约 30 秒加热燃烧室空气以助燃。",
    },
    {
        "id": "term_starting_fluid",
        "en": "Starting Fluid",
        "zh": "启动液",
        "aliases": ["starting fluid", "starter fluid"],
        "pages": [169],
        "chapter_ids": ["ch06"],
        "note": "柴油机冷启动用高易燃助燃液，严禁接触明火、火花或香烟。",
    },
    {
        "id": "term_crankcase",
        "en": "Engine Crankcase",
        "zh": "发动机曲轴箱",
        "aliases": ["crankcase"],
        "pages": [154, 174],
        "chapter_ids": ["ch06"],
        "note": "容纳曲轴及储存机油的箱体，机油压力表反映的是油压而非曲轴箱油量。",
    },
    {
        "id": "term_vapor_liquid_valves",
        "en": "Vapor and Liquid Withdrawal Valves",
        "zh": "气相阀与液相阀",
        "aliases": ["vapor withdrawal valve", "liquid withdrawal valve", "vapor valve", "liquid valve"],
        "pages": [156, 161, 169, 170],
        "chapter_ids": ["ch06"],
        "note": "LP-Gas 拖拉机专用阀门：启动和停机用气相阀，热机运行后切换为液相阀。",
    },
    {
        "id": "term_excess_flow_valve",
        "en": "Excess Flow Relief Valve",
        "zh": "过流安全阀",
        "aliases": ["excess flow relief valve"],
        "pages": [169],
        "chapter_ids": ["ch06"],
        "note": "LP-Gas 阀门开得过快时会触发过流安全阀自动关闭以防泄漏。",
    },
    {
        "id": "term_pressure_plate",
        "en": "Pressure Plate",
        "zh": "离合器压盘",
        "aliases": ["pressure plate"],
        "pages": [171],
        "chapter_ids": ["ch06"],
        "note": "离合器接合时，压盘将摩擦片压紧在飞轮上以传递动力。",
    },
    {
        "id": "term_throw_out_bearing",
        "en": "Throw-Out Bearing",
        "zh": "离合器分离轴承",
        "aliases": ["throw out bearings", "throw-out bearing"],
        "pages": [171],
        "chapter_ids": ["ch06"],
        "note": "行车时脚长期“搭”在离合器踏板上会导致摩擦片早磨并对分离轴承与压盘总成施加额外负荷。",
    },
]

# High-value Chapter 5 technical terms (curated engineering Chinese + brief notes)
CURATED_CH05_TERMS: list[dict] = [
    {
        "id": "term_hydrostatic_steering",
        "en": "Hydrostatic Steering",
        "zh": "全液压转向（静液压转向）",
        "aliases": ["hydrostatic steering", "hydrostatic steering system", "hydrostatic power steering"],
        "pages": [122, 124, 125, 126, 150],
        "chapter_ids": ["ch05"],
        "note": "取消方向盘与前轮之间的机械转向轴和转向器，完全通过液压油路和计量泵实现转向控制。",
    },
    {
        "id": "term_hydraulic_assist_steering",
        "en": "Hydraulic Assist Steering",
        "zh": "液压助力转向",
        "aliases": ["hydraulic assist steering", "hydraulic assist power steering"],
        "pages": [122, 123, 124, 150],
        "chapter_ids": ["ch05"],
        "note": "保留方向盘与前轮之间的机械连杆，同时利用液压执行器提供转向助力；失压时仍可手动转向。",
    },
    {
        "id": "term_manual_steering",
        "en": "Manual Steering",
        "zh": "手动转向",
        "aliases": ["manual steering"],
        "pages": [122, 123],
        "chapter_ids": ["ch05"],
        "note": "不带液压助力的纯机械转向系统，由操作者提供全部转向力，常见于老式或小型拖拉机。",
    },
    {
        "id": "term_worm_gear_ball_nut",
        "en": "Worm Gear and Ball Nut",
        "zh": "转向蜗杆与滚珠螺母",
        "aliases": ["worm gear", "ball nut"],
        "pages": [122, 123],
        "chapter_ids": ["ch05"],
        "note": "手动转向器壳体内的核心传动副，将方向盘旋转运动转化为转向摇臂的摆动。",
    },
    {
        "id": "term_bell_crank",
        "en": "Bell Crank",
        "zh": "转向摇臂",
        "aliases": ["bell crank"],
        "pages": [122, 123],
        "chapter_ids": ["ch05"],
        "note": "宽前桥拖拉机上连接转向直拉杆与左右横拉杆的转角传动臂。",
    },
    {
        "id": "term_tie_rod",
        "en": "Tie Rod",
        "zh": "转向横拉杆",
        "aliases": ["tie rod", "tie rods"],
        "pages": [122, 123, 141, 150],
        "chapter_ids": ["ch05"],
        "note": "将转向摇臂的横向运动传递至两侧转向节臂；调整宽前桥轮距后必须同步调整横拉杆长度。",
    },
    {
        "id": "term_drag_link",
        "en": "Drag Link",
        "zh": "转向直拉杆（纵拉杆）",
        "aliases": ["drag link"],
        "pages": [122, 141],
        "chapter_ids": ["ch05"],
        "note": "将转向器输出运动传递至转向摇臂或前桥转向臂的连杆。",
    },
    {
        "id": "term_band_brake",
        "en": "Band Brake",
        "zh": "带式制动器",
        "aliases": ["band brake", "band brakes"],
        "pages": [125, 126],
        "chapter_ids": ["ch05"],
        "note": "外缩式制动器，通过紧箍在制动鼓外圆周上的摩擦制动带实现制动。",
    },
    {
        "id": "term_shoe_brake",
        "en": "Shoe Brake",
        "zh": "蹄式制动器",
        "aliases": ["shoe brake", "shoe brakes"],
        "pages": [125, 126],
        "chapter_ids": ["ch05"],
        "note": "内张式制动器，由两个带摩擦片的弧形制动蹄向外撑紧制动鼓内壁产生制动力。",
    },
    {
        "id": "term_disk_brake",
        "en": "Disk Brake",
        "zh": "盘式制动器",
        "aliases": ["disk brake", "disk brakes"],
        "pages": [126, 127],
        "chapter_ids": ["ch05"],
        "note": "通过摩擦盘与压盘压紧实现制动，散热与自调性能好，现代大中型拖拉机常用湿式盘式制动。",
    },
    {
        "id": "term_drawbar",
        "en": "Drawbar",
        "zh": "牵引杆",
        "aliases": ["drawbar", "drawbars", "swinging drawbar", "fixed drawbar"],
        "pages": [122, 127, 128, 129, 150],
        "chapter_ids": ["ch05"],
        "note": "用于牵引式机具挂接的拖拉机牵引梁；挂接 PTO 驱动机具时须固定牵引杆以防干涉传动轴。",
    },
    {
        "id": "term_three_point_hitch",
        "en": "Three-Point Hitch",
        "zh": "三点悬挂装置",
        "aliases": ["three-point hitch", "3-point hitch"],
        "pages": [130, 131, 132, 133, 136, 137, 138, 150],
        "chapter_ids": ["ch05"],
        "note": "由两根下拉杆和一根中央上拉杆构成的标准化农机具悬挂系统，分为 I/II/III/IV 类。",
    },
    {
        "id": "term_draft_link",
        "en": "Draft Link",
        "zh": "下拉杆",
        "aliases": ["draft link", "draft links"],
        "pages": [130, 131, 132, 133],
        "chapter_ids": ["ch05"],
        "note": "三点悬挂下方两条承载牵引拉力的拉杆，可配伸缩端或铰接端以便快速对准机具。",
    },
    {
        "id": "term_sway_blocks",
        "en": "Sway Blocks and Chains",
        "zh": "防摆块与防摆链",
        "aliases": ["sway blocks", "sway block", "sway chains", "sway chain"],
        "pages": [131, 132, 150],
        "chapter_ids": ["ch05"],
        "note": "限制三点悬挂机具升至运输位置时的左右横向摆动，防止刮碰后轮轮胎。",
    },
    {
        "id": "term_position_control",
        "en": "Position Control",
        "zh": "位置控制（位调节）",
        "aliases": ["position control", "position response"],
        "pages": [134, 135],
        "chapter_ids": ["ch05"],
        "note": "保持机具相对拖拉机的恒定高度位置，适用于平地作业、播种或后置刮土铲等工况。",
    },
    {
        "id": "term_load_and_depth_control",
        "en": "Load-and-Depth Control",
        "zh": "力位综合控制",
        "aliases": ["load-and-depth control", "load and depth control"],
        "pages": [134, 135],
        "chapter_ids": ["ch05"],
        "note": "兼顾牵引力传感与位置高度控制，避免纯力调节在松软或坚硬土质中耕深剧烈波动。",
    },
    {
        "id": "term_quick_attaching_coupler",
        "en": "Quick-Attaching Coupler",
        "zh": "快速挂接器",
        "aliases": ["quick-attaching coupler", "quick attaching coupler", "quick coupler"],
        "pages": [135, 136, 137],
        "chapter_ids": ["ch05"],
        "note": "装于三点悬挂后端的门形快挂架，操作者无需下车即可完成大型机具的挂接与脱开。",
    },
    {
        "id": "term_tread_width",
        "en": "Tread Width",
        "zh": "轮距",
        "aliases": ["tread width", "tread setting", "tread adjustment"],
        "pages": [139, 140, 141, 146, 150],
        "chapter_ids": ["ch05"],
        "note": "左右车轮中心面之间的距离，可根据作物行距通过翻转轮辐、轮辋夹钳或齿条齿轮等方式调整。",
    },
    {
        "id": "term_ballast",
        "en": "Ballast",
        "zh": "配重",
        "aliases": ["ballast", "liquid ballast", "wheel weights", "frame weights", "front weighting"],
        "pages": [122, 144, 145, 150],
        "chapter_ids": ["ch05"],
        "note": "通过轮胎充液或加装铸铁车轮/车架配重增大附着重量、抑制打滑；轻负荷作业时应拆除多余配重以防压实土壤。",
    },
    {
        "id": "term_dual_rear_tires",
        "en": "Dual Rear Tires",
        "zh": "后轮双胎",
        "aliases": ["dual rear tires", "dual rear wheels", "dual tires", "dual wheels"],
        "pages": [145, 146, 150],
        "chapter_ids": ["ch05"],
        "note": "后桥每侧并装两条轮胎以增大接地面积、分散载荷并减轻土壤压实，但应避免极小半径急转弯。",
    },
    {
        "id": "term_rops",
        "en": "Rollover Protective Structure (ROPS)",
        "zh": "翻车保护结构（ROPS / 防翻架）",
        "aliases": ["rollover protective structure", "roll bar", "roll bars", "Roll-Gard"],
        "pages": [147, 148, 149, 150],
        "chapter_ids": ["ch05"],
        "note": "拖拉机倾翻时保护操作者生存空间的防翻架或安全驾驶室；安全带仅在配备 ROPS 时方可使用。",
    },
]

# Known index translation fixes from the original book appendix
INDEX_ZH_FIXES = {
    "Accumulator system": "蓄能器系统",
    "Band brakes": "带式制动器",
    "Brake systems, methods": "制动系统与制动方式",
    "Disk brakes": "盘式制动器",
    "Double-acting actuator": "双作用执行器",
    "Draft-response": "牵引力响应控制",
    "Draft-response control": "牵引力响应控制（力调节）",
    "Frame weighting": "车架配重",
    "Fresh-air circulation": "新风循环",
    "Hitch dimensions": "悬挂尺寸标准",
    "Hydrostatic steering system": "全液压转向系统",
    "Locking hubs": "锁紧轮毂",
    "Manual brakes": "手动制动器",
    "Manual steering": "手动转向",
    "Noise-level reduction": "降噪设计",
    "Operating safety": "操作安全",
    "Suction control": "入土吸力控制",
}


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")
    return f"term_{s[:48]}" if s else "term_item"


def section_rows(cfg: dict) -> list[tuple]:
    return [
        (s["section_id"], s["title_en"], s["title_zh"]) if isinstance(s, dict) else tuple(s)
        for s in cfg["sections"]
    ]


def assign_section(block: dict, cfg: dict) -> str:
    hint = (block.get("section_hint") or "").strip().lower()
    rows = section_rows(cfg)
    mapping = {key.lower(): sid for sid, title, _ in rows for key in (sid, title)}
    for section in cfg["sections"]:
        if isinstance(section, dict):
            for alias in section.get("hints", []):
                mapping[alias.lower()] = section["section_id"]
    for alias, sid in cfg.get("section_hint_map", cfg.get("hint_map", {})).items():
        mapping[alias.strip().lower()] = sid
    if mapping.get(hint) not in {row[0] for row in rows}:
        raise ValueError(f"Unknown section_hint {hint!r} on page {block.get('source_page_en')}")
    return mapping[hint]


def assign_ch06_section(block: dict, state: dict) -> str:
    sid = assign_section(block, get_chapter_config("ch06"))
    en_upper = (block.get("en") or "").strip().upper()
    btype = block.get("type")

    if btype == "heading":
        if "POWER TAKEOFF" in en_upper or "MISCELLANEOUS TRACTOR CONTROLS" in en_upper:
            state["in_pto_or_misc"] = True
        elif "STARTING THE TRACTOR ENGINE" in en_upper:
            state["in_pto_or_misc"] = False

    if sid == "ch06_s03" and state.get("in_pto_or_misc"):
        return "ch06_s04"
    return sid


def _load_extra_curated_terms() -> tuple[list[dict], dict[str, list[str]]]:
    data_dir = Path(__file__).resolve().parent / "data"
    new_terms: list[dict] = []
    shared_chapters: dict[str, list[str]] = {}
    for data_path in sorted(data_dir.glob("curated_terms_*.json")):
        payload = json.loads(data_path.read_text(encoding="utf-8"))
        new_terms.extend(payload.get("new_terms") or payload.get("terms") or [])
        for tid, chs in (payload.get("shared_existing_chapters") or {}).items():
            shared_chapters[tid] = sorted(set(shared_chapters.get(tid, [])) | set(chs))
    return new_terms, shared_chapters


def _all_fmo_curated_terms() -> list[dict]:
    extra_terms, shared_chapters = _load_extra_curated_terms()
    merged: list[dict] = []
    seen_ids: set[str] = set()
    for t in CURATED_CH06_TERMS + CURATED_CH05_TERMS + extra_terms:
        if t["id"] in seen_ids:
            continue
        item = t.copy()
        extra_chs = shared_chapters.get(item["id"])
        if extra_chs:
            item["chapter_ids"] = sorted(set(item.get("chapter_ids", [])) | set(extra_chs))
        merged.append(item)
        seen_ids.add(item["id"])
    return merged


def build_terms_json(book_id: str = BOOK_ID) -> list[dict]:
    book = get_book_config(book_id)
    terms: list[dict] = []
    seen_en: set[str] = set()
    seen_ids: set[str] = set()

    curated = _all_fmo_curated_terms() if book_id == BOOK_ID else book.get("curated_terms", [])
    for t in curated:
        terms.append(t.copy())
        seen_en.add(t["en"].lower())
        seen_ids.add(t["id"])
        for al in t.get("aliases", []):
            seen_en.add(al.lower())

    raw_dir = WORK_DIR if book_id == BOOK_ID else WORK_DIR / book_id
    raw_path = Path(book.get("terms_raw", raw_dir / "terms_raw.json"))
    if raw_path.exists():
        raw_entries = json.loads(raw_path.read_text(encoding="utf-8"))
        for entry in raw_entries:
            en = entry["en"].strip()
            zh = entry["zh"].strip()
            if book_id == BOOK_ID:
                zh = INDEX_ZH_FIXES.get(en, zh)
            if len(en) < 2 or en.lower() in seen_en:
                continue
            tid = slugify(en)
            if tid in seen_ids:
                print(f"[assemble] slug collision {tid}: skipped {en!r}")
                continue
            pages = entry.get("pages", [])
            ch_ids = [
                cid for cid, cfg in book["chapters"].items()
                if any(cfg["en_book_page_start"] <= p <= cfg["en_book_page_end"] for p in pages)
            ]
            terms.append(
                {
                    "id": tid,
                    "en": en,
                    "zh": zh,
                    "pages": pages,
                    "chapter_ids": ch_ids,
                }
            )
            seen_en.add(en.lower())
            seen_ids.add(tid)

    out_path = get_book_content_dir(book_id) / "terms.json"
    data = json.loads(out_path.read_text(encoding="utf-8")) if out_path.exists() else {}
    old = [t for t in data.get("terms", []) if "audio" in t]
    by_id = {t["id"]: t for t in old if "id" in t}
    by_en = {t["en"].lower(): t for t in old if "en" in t}
    for term in terms:
        match = by_id.get(term["id"]) or by_en.get(term["en"].lower())
        if match:
            term["audio"] = match["audio"]
    data.update(book_id=book_id, terms=terms)
    write_json(out_path, data)
    print(f"[assemble] terms.json written: {len(terms)} terms")
    return terms


def match_block_terms(block: dict, ch_terms: list[dict]) -> list[str]:
    if block["type"] in ("figure", "heading"):
        return []
    haystack = " ".join([block.get("en") or ""] + (block.get("items_en") or [])).lower()
    if not haystack:
        return []
    matched: list[str] = []
    for t in ch_terms:
        patterns = [t["en"]] + list(t.get("aliases") or [])
        for p in patterns:
            p_low = p.lower().strip()
            if len(p_low) < 3:
                continue
            if re.search(rf"\b{re.escape(p_low)}\b", haystack):
                matched.append(t["id"])
                break
        if len(matched) >= 5:
            break
    return matched


def assemble_chapter(chapter_id: str = "ch06", book_id: str = BOOK_ID) -> None:
    cfg = get_chapter_config(chapter_id, book_id)
    work_ch = WORK_DIR / chapter_id

    def slice_order(path: Path):
        suffix = path.stem[len("slice_"):]
        return (0, int(suffix), path.name) if suffix.isdecimal() else (1, 0, path.name)

    slices = sorted(work_ch.glob("slice_*.json"), key=slice_order)
    if not slices:
        raise FileNotFoundError(f"No slice_*.json in {work_ch}")
    numeric_indices = [
        int(p.stem[len("slice_"):]) for p in slices if p.stem[len("slice_"):].isdecimal()
    ]
    if numeric_indices:
        expected_max = max(numeric_indices)
        expected_count = cfg.get("expected_slices")
        if expected_count is not None:
            expected_max = max(expected_max, int(expected_count))
        missing = [
            f"slice_{idx}.json"
            for idx in range(1, expected_max + 1)
            if idx not in numeric_indices
        ]
        if missing:
            raise FileNotFoundError(
                f"Missing source slice(s) in {work_ch}: {', '.join(missing)}"
            )
    elif cfg.get("expected_slices") is not None and len(slices) != int(cfg["expected_slices"]):
        raise ValueError(
            f"Expected {cfg['expected_slices']} slices in {work_ch}, found {len(slices)}"
        )
    raw_blocks: list[dict] = []
    for sp in slices:
        raw_blocks.extend(json.loads(sp.read_text(encoding="utf-8")))

    # Stitch cross-slice continuation blocks cleanly (e.g. p.157 -> p.158)
    if not raw_blocks:
        raise ValueError(f"No blocks in {work_ch}")
    ch06 = book_id == BOOK_ID and chapter_id == "ch06"
    stitched: list[dict] = []
    for blk in raw_blocks:
        if blk.get("continues_from_prev") and stitched and stitched[-1].get("continues_to_next"):
            if "section_hint" in blk:
                assign_section(blk, cfg)
            prev = stitched[-1]
            prev["en"] = (prev["en"].rstrip() + " " + blk["en"].lstrip()).strip()
            # Prefer clean merged Chinese if previous ended incomplete
            prev_zh = prev["zh"].rstrip("… .，,")
            blk_zh = blk["zh"].lstrip("… .，,")
            prev["zh"] = prev_zh + blk_zh
            if blk.get("editorial_note"):
                prev["editorial_note"] = (
                    (prev["editorial_note"] + "；" + blk["editorial_note"])
                    if prev.get("editorial_note")
                    else blk["editorial_note"]
                )
            prev["continues_to_next"] = False
            continue
        stitched.append(blk)

    state: dict = {}
    section_ids = [
        assign_ch06_section(blk, state) if ch06 else assign_section(blk, cfg)
        for blk in stitched
    ]
    terms = build_terms_json(book_id)
    curated_ids = {t["id"] for t in _all_fmo_curated_terms()}
    tag_candidates = [t for t in terms if chapter_id in t["chapter_ids"]
                      and (book_id != BOOK_ID or t["id"] in curated_ids)]

    final_blocks: list[dict] = []
    first_block_per_section: dict[str, str] = {}

    for i, blk in enumerate(stitched, start=1):
        block_id = f"{chapter_id}_b{i:03d}"
        sec_id = section_ids[i - 1]
        if sec_id not in first_block_per_section:
            first_block_per_section[sec_id] = block_id

        out_blk: dict = {
            "block_id": block_id,
            "type": blk["type"],
            "section_id": sec_id,
            "source_page_en": blk["source_page_en"],
            "source_page_zh": blk["source_page_zh"],
            "en": (blk.get("en") or "").strip(),
            "zh": (blk.get("zh") or "").strip(),
        }
        if blk["type"] == "heading":
            out_blk["level"] = blk.get("level", 2)
        if blk.get("items_en"):
            out_blk["items_en"] = blk["items_en"]
            out_blk["items_zh"] = blk.get("items_zh") or []
        if blk["type"] == "figure":
            out_blk["fig_no"] = blk.get("fig_no")
            if blk.get("image_file"):
                out_blk["image_path"] = f"books/{book_id}/images/{blk['image_file']}"
        if blk["type"] == "callout":
            out_blk["callout_kind"] = blk.get("callout_kind", "note")
        if blk["type"] == "quiz":
            out_blk["quiz_number"] = blk.get("quiz_number")
        if blk.get("editorial_note"):
            out_blk["editorial_note"] = blk["editorial_note"]

        term_ids = match_block_terms(out_blk, tag_candidates)
        if term_ids:
            out_blk["term_ids"] = term_ids

        final_blocks.append(out_blk)

    sections = [
        {
            "section_id": sid,
            "title_en": ten,
            "title_zh": tzh,
            "first_block_id": first_block_per_section.get(sid, final_blocks[0]["block_id"]),
        }
        for sid, ten, tzh in section_rows(cfg)
    ]

    chapter_obj = {
        "book_id": book_id,
        "chapter_id": chapter_id,
        "order": cfg["order"],
        "title_en": cfg["title_en"],
        "title_zh": cfg["title_zh"],
        "cover_image": f"books/{book_id}/images/{chapter_id}_cover.webp",
        "page_range_en": cfg["page_range_en"],
        "sections": sections,
        "blocks": final_blocks,
    }

    out_path = get_book_content_dir(book_id) / "chapters" / f"{chapter_id}.json"
    write_json(out_path, chapter_obj)

    # Quick stats
    by_sec: dict[str, int] = {}
    figs = 0
    notes = 0
    for b in final_blocks:
        by_sec[b["section_id"]] = by_sec.get(b["section_id"], 0) + 1
        if b["type"] == "figure":
            figs += 1
        if b.get("editorial_note"):
            notes += 1
    print(f"[assemble] {chapter_id}.json written: {len(final_blocks)} blocks, {figs} figures, {notes} editorial notes")
    print(f"[assemble] blocks per section: {by_sec}")


def assemble_ch06() -> None:
    assemble_chapter()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chapter", default="ch06")
    parser.add_argument("--book", default=BOOK_ID)
    args = parser.parse_args()
    assemble_chapter(args.chapter, args.book)


if __name__ == "__main__":
    main()
