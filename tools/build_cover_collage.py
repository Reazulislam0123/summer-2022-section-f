#!/usr/bin/env python3
"""Build large, crisp 44-avatar white-sticker cover collages from all extracted avatars.

Outputs:
  - assets/img/cover/batch-collage-wide.webp + assets/data/cover-collage-wide.json (4x11 desktop)
  - assets/img/cover/batch-collage.webp      + assets/data/cover-collage.json      (6-row mobile/portrait)
"""

from __future__ import annotations

import json
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
STUDENTS_JSON = ROOT / "assets/data/students.json"


def prepare_upper_body_cutout(path: Path, target_head_row_h: int) -> Image.Image:
    """Crop excess transparency, normalize full-body shots to waist-up, and resize consistently."""
    im = Image.open(path).convert("RGBA")
    alpha = im.getchannel("A")
    bbox = alpha.getbbox()
    if bbox:
        im = im.crop(bbox)

    w, h = im.size
    max_h = int(w * 1.48)
    if h > max_h:
        im = im.crop((0, 0, w, max_h))
        w, h = im.size

    a = im.getchannel("A")
    head_band = a.crop((0, int(h * 0.03), w, max(int(h * 0.03) + 4, int(h * 0.26)))).getbbox()
    head_w = (head_band[2] - head_band[0]) if head_band else int(w * 0.45)

    scale_h = target_head_row_h / max(1, h)
    scale_head = (target_head_row_h * 0.25) / max(24, head_w)
    scale = (scale_h * 0.52) + (scale_head * 0.48)
    scale = max(scale_h * 0.72, min(scale_h * 1.24, scale))

    nw = max(40, int(round(w * scale)))
    nh = max(40, int(round(h * scale)))
    if nw > int(target_head_row_h * 0.96):
        s2 = (target_head_row_h * 0.96) / nw
        nw = int(round(nw * s2))
        nh = int(round(nh * s2))

    return im.resize((nw, nh), Image.Resampling.LANCZOS)


def add_sticker_border(im: Image.Image, border_px: int = 9) -> Image.Image:
    """Pad cutout and add a crisp white die-cut sticker outline + subtle drop shadow."""
    pad = border_px + 12
    w, h = im.size
    padded = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    padded.paste(im, (pad, pad), im)

    alpha = padded.getchannel("A")
    dilated = alpha.filter(ImageFilter.MaxFilter(border_px * 2 + 1))
    dilated = dilated.filter(ImageFilter.GaussianBlur(0.8))
    dilated = dilated.point(lambda p: min(255, int(p * 1.35)) if p > 24 else 0)

    shadow_alpha = dilated.filter(ImageFilter.GaussianBlur(6))
    shadow_alpha = shadow_alpha.point(lambda p: int(p * 0.24))
    shadow = Image.new("RGBA", padded.size, (20, 24, 52, 0))
    shadow.putalpha(shadow_alpha)

    sticker = Image.new("RGBA", padded.size, (255, 255, 255, 0))
    sticker.putalpha(dilated)

    out = Image.new("RGBA", padded.size, (0, 0, 0, 0))
    out.alpha_composite(shadow, (0, 4))
    out.alpha_composite(sticker)
    out.alpha_composite(padded)
    return out


def build_variant(
    ordered_rows: list[list[dict]],
    canvas_w: int,
    canvas_h: int,
    row_cutout_h: int,
    row_top_ys: list[int],
    bottom_cut_y: int,
    side_margin: int,
    border_px: int,
    out_img: Path,
    out_json: Path,
) -> None:
    canvas = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    hotspots: list[dict] = []

    max_cols = max(len(r) for r in ordered_rows)
    usable_w = canvas_w - side_margin * 2

    for r_idx, row_students in enumerate(ordered_rows):
        count = len(row_students)
        stickers = []
        for s in row_students:
            cut = prepare_upper_body_cutout(ROOT / s["avatar"], row_cutout_h)
            stk = add_sticker_border(cut, border_px=border_px)
            stickers.append((s, stk))

        inset = 45 if count < max_cols else 0
        # Slight horizontal stagger between even and odd rows when equal counts
        stagger_x = 18 if (count == max_cols and r_idx % 2 == 1) else (-18 if (count == max_cols and r_idx % 2 == 0) else 0)
        span_w = usable_w - inset * 2 - 36
        step_x = span_w / count
        base_y = row_top_ys[r_idx]

        for c_idx, (s, stk) in enumerate(stickers):
            sw, sh = stk.size
            cx = side_margin + 18 + inset + stagger_x + step_x * (c_idx + 0.5)
            wave_y = ((c_idx % 2) * 14) - 7
            px = int(round(cx - sw / 2))
            py = int(round(base_y + wave_y))
            px = max(10, min(canvas_w - sw - 10, px))

            canvas.alpha_composite(stk, (px, py))

            hw = int(sw * 0.70)
            hx = px + (sw - hw) // 2
            hotspots.append({
                "id": s["id"],
                "slug": s["slug"],
                "name": s["name"],
                "hometown": s["hometown"],
                "x": hx,
                "y": py + 6,
                "w": hw,
                "h": int(sh * 0.48),
            })

    if bottom_cut_y < canvas_h:
        clear_mask = Image.new("L", (canvas_w, canvas_h), 255)
        draw = ImageDraw.Draw(clear_mask)
        draw.rectangle([0, bottom_cut_y, canvas_w, canvas_h], fill=0)
        r, g, b, a = canvas.split()
        a = ImageChops.multiply(a, clear_mask)
        canvas = Image.merge("RGBA", (r, g, b, a))

    final_bbox = canvas.getchannel("A").getbbox()
    if final_bbox:
        x1, y1, x2, y2 = final_bbox
        x1 = max(0, x1 - 14)
        y1 = max(0, y1 - 14)
        x2 = min(canvas_w, x2 + 14)
        y2 = min(canvas_h, y2 + 10)
        canvas = canvas.crop((x1, y1, x2, y2))
        fw, fh = canvas.size
        norm_hotspots = [
            {
                "id": h["id"],
                "slug": h["slug"],
                "name": h["name"],
                "hometown": h["hometown"],
                "xPct": round((h["x"] - x1) / fw * 100, 2),
                "yPct": round((h["y"] - y1) / fh * 100, 2),
                "wPct": round(h["w"] / fw * 100, 2),
                "hPct": round(min(h["h"], y2 - h["y"]) / fh * 100, 2),
            }
            for h in hotspots
        ]
    else:
        fw, fh = canvas.size
        norm_hotspots = []

    out_img.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_img, format="WEBP", quality=88, alpha_quality=82, method=4)
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(
        json.dumps({"width": fw, "height": fh, "count": len(norm_hotspots), "hotspots": norm_hotspots}, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"Generated {out_img.relative_to(ROOT)}: {fw}x{fh}, {out_img.stat().st_size} bytes, {len(norm_hotspots)} hotspots.")


def main() -> None:
    students = json.loads(STUDENTS_JSON.read_text("utf-8"))["students"]
    assert len(students) == 44, f"Expected 44 students, got {len(students)}"

    # 1. Portrait 6-row layout (7 + 8 + 7 + 8 + 7 + 7 = 44) for mobile
    p_counts = [7, 8, 7, 8, 7, 7]
    p_rows = []
    idx = 0
    for c in p_counts:
        p_rows.append(students[idx : idx + c])
        idx += c
    build_variant(
        ordered_rows=p_rows,
        canvas_w=1500,
        canvas_h=1820,
        row_cutout_h=350,
        row_top_ys=[44, 322, 602, 882, 1162, 1442],
        bottom_cut_y=1754,
        side_margin=64,
        border_px=9,
        out_img=ROOT / "assets/img/cover/batch-collage.webp",
        out_json=ROOT / "assets/data/cover-collage.json",
    )

    # 2. Widescreen 4x11 layout (11 + 11 + 11 + 11 = 44) with females centered in Row 1
    by_id = {s["id"]: s for s in students}
    row1_ids = [8, 9, 1, 2, 3, 4, 5, 6, 7, 10, 11]
    w_rows = [
        [by_id[i] for i in row1_ids],
        [by_id[i] for i in range(12, 23)],
        [by_id[i] for i in range(23, 34)],
        [by_id[i] for i in range(34, 45)],
    ]
    build_variant(
        ordered_rows=w_rows,
        canvas_w=2340,
        canvas_h=1360,
        row_cutout_h=390,
        row_top_ys=[36, 336, 636, 936],
        bottom_cut_y=1280,
        side_margin=84,
        border_px=10,
        out_img=ROOT / "assets/img/cover/batch-collage-wide.webp",
        out_json=ROOT / "assets/data/cover-collage-wide.json",
    )


if __name__ == "__main__":
    main()
