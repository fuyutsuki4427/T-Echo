"""Extract cleaned Chinese reference text, embedded figures (WebP), and book glossary from ZH PDF."""

from __future__ import annotations

import argparse
import io
import json
import re
from pathlib import Path

import fitz
from PIL import Image

from config import BOOK_CONTENT_DIR, CHAPTERS, WORK_DIR, ZH_PDF_PATH

PUA_BULLET_RE = re.compile(r"[\uf06c\uf06e\uf06f\uf0b7\uf0a7]")


def rect_overlap_ratio(a: fitz.Rect, b: fitz.Rect) -> float:
    inter = a & b
    if inter.is_empty or a.get_area() <= 0:
        return 0.0
    return inter.get_area() / a.get_area()


def clean_zh_text(s: str) -> str:
    s = PUA_BULLET_RE.sub("• ", s)
    s = re.sub(r"[ \t]+", " ", s)
    lines = [ln.strip() for ln in s.splitlines()]
    lines = [ln for ln in lines if ln]
    return "\n".join(lines)


def extract_chapter_zh(chapter_id: str) -> None:
    cfg = CHAPTERS[chapter_id]
    doc = fitz.open(ZH_PDF_PATH)

    work_ch = WORK_DIR / chapter_id
    work_ch.mkdir(parents=True, exist_ok=True)
    img_out_dir = BOOK_CONTENT_DIR / "images"
    img_out_dir.mkdir(parents=True, exist_ok=True)

    pages_out = []
    exported_images = []
    seen_xrefs: set[int] = set()
    img_seq = 0

    for pdf_pno in range(cfg["zh_pdf_start"], cfg["zh_pdf_end"] + 1):
        page = doc[pdf_pno - 1]
        page_w = page.rect.width
        page_h = page.rect.height

        # Gather bounding boxes of significant images on this page
        img_infos = page.get_image_info(xrefs=True)
        img_rects: list[fitz.Rect] = []
        page_imgs = []

        for info in img_infos:
            bbox = fitz.Rect(info["bbox"])
            xref = info.get("xref", 0)
            if bbox.width < 55 or bbox.height < 55:
                continue
            img_rects.append(bbox)
            if xref and xref not in seen_xrefs:
                seen_xrefs.add(xref)
                try:
                    raw = doc.extract_image(xref)
                    pil_img = Image.open(io.BytesIO(raw["image"])).convert("RGB")
                except Exception:
                    continue
                # Respect PDF image transform orientation (some Word-exported images are stored rotated 180 deg)
                tr = info.get("transform") or (1, 0, 0, 1, 0, 0)
                if tr[0] < 0 and tr[3] < 0:
                    pil_img = pil_img.rotate(180, expand=True)
                elif tr[0] < 0 and tr[3] > 0:
                    pil_img = pil_img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
                elif tr[0] > 0 and tr[3] < 0:
                    pil_img = pil_img.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
                if pil_img.width < 80 or pil_img.height < 80:
                    continue
                # Resize wide images to <= 1200px width
                if pil_img.width > 1200:
                    new_h = int(pil_img.height * 1200 / pil_img.width)
                    pil_img = pil_img.resize((1200, new_h), Image.Resampling.LANCZOS)

                img_seq += 1
                fname = (
                    f"{chapter_id}_cover.webp"
                    if pdf_pno == cfg["zh_pdf_start"] and img_seq == 1
                    else f"{chapter_id}_raw_{pdf_pno}_{img_seq:02d}.webp"
                )
                out_path = img_out_dir / fname
                pil_img.save(out_path, format="WEBP", quality=82, method=4)
                img_rec = {
                    "filename": fname,
                    "zh_pdf_page": pdf_pno,
                    "bbox": [round(x, 1) for x in bbox],
                    "width": pil_img.width,
                    "height": pil_img.height,
                    "size_kb": round(out_path.stat().st_size / 1024, 1),
                }
                page_imgs.append(img_rec)
                exported_images.append(img_rec)

        # Extract text blocks and filter out diagram callouts (>85% inside an image) and page footers
        raw_blocks = page.get_text("blocks")
        kept_blocks = []
        dropped_overlay = []
        for b in raw_blocks:
            x0, y0, x1, y1, text, bno, btype = b
            if btype != 0:
                continue
            cleaned = clean_zh_text(text)
            if not cleaned:
                continue
            brect = fitz.Rect(x0, y0, x1, y1)
            # Filter standalone page numbers near bottom margin
            if y0 > page_h * 0.90 and re.fullmatch(r"\d{1,3}", cleaned):
                continue
            max_ov = max((rect_overlap_ratio(brect, ir) for ir in img_rects), default=0.0)
            if max_ov > 0.85:
                dropped_overlay.append({"text": cleaned, "bbox": [round(x0, 1), round(y0, 1), round(x1, 1), round(y1, 1)]})
                continue
            col = 0 if (x0 + x1) / 2 < page_w * 0.50 else 1
            if (x1 - x0) > page_w * 0.58:
                col = -1  # full-width
            kept_blocks.append(
                {
                    "col": col,
                    "bbox": [round(x0, 1), round(y0, 1), round(x1, 1), round(y1, 1)],
                    "text": cleaned,
                }
            )

        # Sort: full-width top items first if near top, else left column then right column
        kept_blocks.sort(key=lambda item: (0 if item["col"] == -1 and item["bbox"][1] < 160 else (1 if item["col"] == 0 else (2 if item["col"] == 1 else 3)), item["bbox"][1], item["bbox"][0]))

        pages_out.append(
            {
                "zh_pdf_page": pdf_pno,
                "en_book_page_est": cfg["en_book_page_start"] + (pdf_pno - cfg["zh_pdf_start"]),
                "images": page_imgs,
                "blocks": kept_blocks,
                "dropped_overlay_count": len(dropped_overlay),
            }
        )

    out_json = work_ch / "zh_clean.json"
    out_json.write_text(json.dumps(pages_out, ensure_ascii=False, indent=2), encoding="utf-8")

    img_meta = work_ch / "zh_images_meta.json"
    img_meta.write_text(json.dumps(exported_images, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"[extract_zh] {chapter_id}: {len(pages_out)} pages cleaned -> {out_json}")
    print(f"[extract_zh] {chapter_id}: {len(exported_images)} images exported to WebP -> {img_out_dir}")


def extract_glossary() -> None:
    """Parse the English-Chinese glossary index on ZH PDF pages 296-305."""
    doc = fitz.open(ZH_PDF_PATH)
    entries = []
    current_parent = None
    line_re = re.compile(r"^([A-Za-z][A-Za-z0-9\-/,'() ]+?)\s+([\u4e00-\u9fff][^\.…]*?)\s*[…\.·]{2,}\s*([\d,\s\-–，]+)$")

    for pno in range(296, 306):
        page = doc[pno - 1]
        page_w = page.rect.width
        # Extract per column so two-column index stays ordered
        blocks = page.get_text("blocks")
        cols: list[list[tuple[float, str]]] = [[], []]
        for x0, y0, x1, y1, txt, *_ in blocks:
            col = 0 if (x0 + x1) / 2 < page_w * 0.5 else 1
            cols[col].append((y0, txt))
        for col in cols:
            col.sort(key=lambda t: t[0])
            raw_lines = []
            for _, txt in col:
                for ln in txt.splitlines():
                    ln = ln.strip()
                    if ln and not re.fullmatch(r"\d{1,3}", ln):
                        raw_lines.append(ln)
            # Merge wrapped lines
            merged: list[str] = []
            for ln in raw_lines:
                if re.fullmatch(r"[A-Z]", ln):
                    continue
                if merged and not re.search(r"[…\.·]{2,}\s*[\d,\s\-–，]+$", merged[-1]) and (
                    ln[0].islower() or ln[0].isdigit() or re.match(r"^[\u4e00-\u9fff…\.]", ln)
                ):
                    merged[-1] = merged[-1] + " " + ln
                else:
                    merged.append(ln)

            for ln in merged:
                m = line_re.match(ln)
                if m:
                    en = re.sub(r"\s+", " ", m.group(1)).strip(" ,")
                    zh = re.sub(r"\s+", " ", m.group(2)).strip(" ,")
                    pages_str = m.group(3).replace("，", ",")
                    pages = [int(x) for x in re.findall(r"\d+", pages_str)]
                    entries.append({"en": en, "zh": zh, "pages": pages, "source_page": pno})

    out_path = WORK_DIR / "terms_raw.json"
    out_path.write_text(json.dumps(entries, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[extract_zh] glossary: parsed {len(entries)} entries -> {out_path}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chapter", default="ch06")
    parser.add_argument("--glossary", action="store_true")
    args = parser.parse_args()
    extract_chapter_zh(args.chapter)
    if args.glossary:
        extract_glossary()


if __name__ == "__main__":
    main()
