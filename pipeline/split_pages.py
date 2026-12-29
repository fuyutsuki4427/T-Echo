"""Split A3 spread pages from FMO-Tractor(1).pdf into clean single logical pages."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import fitz
import numpy as np
from PIL import Image

from config import CHAPTERS, EN_PDF_PATH, WORK_DIR


def find_split_x(img_gray: np.ndarray) -> int:
    """Locate the book spine / center gutter near the horizontal middle."""
    h, w = img_gray.shape
    lo = int(w * 0.45)
    hi = int(w * 0.55)
    # Sample middle 70% vertically to avoid top/bottom scanner edges
    band = img_gray[int(h * 0.15) : int(h * 0.85), lo:hi]
    col_mean = band.mean(axis=0)
    # Center gutter is usually the darkest vertical strip near the middle
    gutter_rel = int(np.argmin(col_mean))
    return lo + gutter_rel


def trim_black_borders(pil_img: Image.Image) -> Image.Image:
    """Trim outer dark scanner borders (especially top/bottom/outer edges) gently."""
    arr = np.asarray(pil_img.convert("L"))
    h, w = arr.shape
    row_mean = arr.mean(axis=1)
    col_mean = arr.mean(axis=0)

    top = 0
    while top < int(h * 0.08) and row_mean[top] < 160:
        top += 1
    bottom = h
    while bottom > int(h * 0.92) and row_mean[bottom - 1] < 160:
        bottom -= 1
    left = 0
    while left < int(w * 0.06) and col_mean[left] < 160:
        left += 1
    right = w
    while right > int(w * 0.94) and col_mean[right - 1] < 160:
        right -= 1

    # Add tiny safety margin if trimmed
    top = max(0, top)
    left = max(0, left)
    bottom = min(h, bottom)
    right = min(w, right)
    return pil_img.crop((left, top, right, bottom))


def split_chapter(chapter_id: str, dpi: int = 200) -> list[dict]:
    cfg = CHAPTERS[chapter_id]
    out_dir = WORK_DIR / chapter_id / "en_pages"
    out_dir.mkdir(parents=True, exist_ok=True)

    doc = fitz.open(EN_PDF_PATH)
    book_page = cfg["en_book_page_start"]
    skip_pages = set(cfg.get("en_skip_book_pages", ()))
    records: list[dict] = []
    bundle_pdf = fitz.open()

    for pdf_pno in range(cfg["en_pdf_start"], cfg["en_pdf_end"] + 1):
        page = doc[pdf_pno - 1]
        pix = page.get_pixmap(dpi=dpi)
        pil_full = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)

        is_spread = pix.width > pix.height
        halves: list[tuple[str, Image.Image]] = []
        if not is_spread:
            halves.append(("single", pil_full))
        else:
            split_x = find_split_x(np.asarray(pil_full.convert("L")))
            want_left = not (pdf_pno == cfg["en_pdf_start"] and cfg["en_first_half"] == "right")
            want_right = not (pdf_pno == cfg["en_pdf_end"] and cfg["en_last_half"] == "left")
            if want_left:
                halves.append(("left", pil_full.crop((0, 0, split_x, pil_full.height))))
            if want_right:
                halves.append(("right", pil_full.crop((split_x, 0, pil_full.width, pil_full.height))))

        for side, crop_img in halves:
            while book_page in skip_pages:
                book_page += 1
            cleaned = trim_black_borders(crop_img)
            img_name = f"p{book_page:03d}.png"
            img_path = out_dir / img_name
            cleaned.save(img_path, format="PNG", optimize=True)

            # Also add JPEG-compressed high-res page to a single-page review PDF for crisp multimodal reading
            jpg_buf = fitz.open()
            tmp_jpg = out_dir / f"_tmp_{book_page:03d}.jpg"
            cleaned.save(tmp_jpg, format="JPEG", quality=88)
            pdf_page = bundle_pdf.new_page(width=cleaned.width, height=cleaned.height)
            pdf_page.insert_image(pdf_page.rect, filename=str(tmp_jpg))
            tmp_jpg.unlink(missing_ok=True)
            jpg_buf.close()

            records.append(
                {
                    "book_page": book_page,
                    "source_pdf_page": pdf_pno,
                    "side": side,
                    "width": cleaned.width,
                    "height": cleaned.height,
                    "image": str(img_path.relative_to(WORK_DIR.parent)),
                }
            )
            book_page += 1

    bundle_path = WORK_DIR / chapter_id / f"{chapter_id}_en_pages.pdf"
    bundle_pdf.save(bundle_path, deflate=True)
    bundle_pdf.close()

    meta_path = WORK_DIR / chapter_id / "en_pages_meta.json"
    meta_path.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[split_pages] {chapter_id}: exported {len(records)} logical pages -> {out_dir}")
    print(f"[split_pages] bundled review PDF: {bundle_path} ({bundle_path.stat().st_size / 1024 / 1024:.2f} MB)")
    return records


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chapter", default="ch06")
    parser.add_argument("--dpi", type=int, default=200)
    args = parser.parse_args()
    split_chapter(args.chapter, dpi=args.dpi)


if __name__ == "__main__":
    main()
