#!/usr/bin/env python3
"""Phase 0 asset extraction & optimization pipeline for Elegant Minimalist Travel Magazine.pptx.

Extracts all 218 media assets, optimizes photos and watercolor textures to WebP,
decodes the Slide 20 YouTube QR code, pairs all 44 student profiles with their
cutout avatars, and generates structured JSON manifests in assets/data/.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
PPTX_PATH = ROOT / "Elegant Minimalist Travel Magazine.pptx"
ASSETS_DIR = ROOT / "assets"
DATA_DIR = ASSETS_DIR / "data"
IMG_DIR = ASSETS_DIR / "img"

NS = {
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
}
R_EMBED = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed"

SLIDE_W_PX = 793.3
SLIDE_H_PX = 1122.7

SPREAD_META = {
    6: ("ch-01-system-restart", "System Restart", "Batch 62F Picnic · DIU"),
    7: ("ch-02-campus-unity", "Campus Unity", "From Strangers in 2022 to Family in 2026"),
    8: ("ch-03-compiling-futures", "Compiling Our Futures", "Brotherhood & Collective Energy"),
    9: ("ch-04-campus-addas", "Bamboo Hut & Addas", "Afternoon Snacks & Candid Hours"),
    10: ("ch-05-on-the-pitch", "On the Pitch", "Football & Green Field Glory"),
    11: ("ch-06-classroom-celebrations", "Classroom Celebrations", "Cake Cutting & Milestone Days"),
    12: ("ch-07-green-campus-picnics", "Under the Trees", "Lawn Gatherings & Shared Plates"),
    13: ("ch-08-coxs-bazar-tour", "Waves & Horizons", "Coastal Trips & Study Tour"),
    14: ("ch-09-mentors-blueprint", "Architects of Our Blueprint", "Mentors & Faculty of DIU CSE"),
    15: ("ch-10-formal-days", "Formal Days & Defenses", "Presentations, Suits & Sarees"),
    16: ("ch-11-wedding-night", "Lights & Celebration", "Holud & Wedding Night Memories"),
    17: ("ch-12-midnight-tours", "Midnight Tours", "City Lights, Metro & Empty Streets"),
    18: ("ch-13-atrium-echoes", "Atrium Echoes", "Candid Frames Around Campus"),
    19: ("closing-reflection", "From Hello World to Final Deployment", "Closing Reflection · Batch 62_F"),
}


def emu_to_px(emu: str | int) -> float:
    return round(int(emu) / 914400 * 96, 2)


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or "item"


def parse_student_lines(lines: list[str]) -> dict[str, str]:
    """Parse name, hometown, phone, and email cleanly from PPTX textbox lines."""
    cleaned = [" ".join(line.split()) for line in lines if line.strip()]
    name = cleaned[0] if cleaned else ""
    rest = " | ".join(cleaned[1:])

    email_match = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", rest)
    email = email_match.group(0) if email_match else ""
    if email:
        rest = rest.replace(email, " ")

    phone_match = re.search(r"\b01\d{8,10}\b", rest)
    phone = phone_match.group(0) if phone_match else ""
    if phone:
        rest = rest.replace(phone, " ")

    # Clean leftover pipe separators and whitespace for hometown
    hometown_parts = [p.strip(" |,") for p in rest.split("|") if p.strip(" |,")]
    hometown = ", ".join(hometown_parts)
    if hometown and not hometown.endswith("."):
        hometown = hometown.strip()

    return {
        "name": name,
        "hometown": hometown,
        "phone": phone,
        "email": email,
    }


def decode_qr_from_bytes(raw_bytes: bytes) -> str:
    """Decode clean black-on-white/transparent QR code using pure Python + Pillow."""
    rgba = Image.open(io.BytesIO(raw_bytes)).convert("RGBA")
    bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
    bg.paste(rgba, (0, 0), rgba)
    gray = bg.convert("L")
    w, h = gray.size
    px = gray.load()

    minx, miny, maxx, maxy = w, h, 0, 0
    for y in range(h):
        for x in range(w):
            if px[x, y] < 128:
                minx = min(minx, x)
                miny = min(miny, y)
                maxx = max(maxx, x)
                maxy = max(maxy, y)
    span = maxx - minx + 1
    run = 0
    for x in range(minx, maxx + 1):
        if px[x, miny + 2] < 128:
            run += 1
        else:
            break
    mod = run / 7.0
    n = min([21, 25, 29, 33, 37, 41], key=lambda v: abs(v - span / mod))
    step = span / n
    grid = [
        [1 if px[int(minx + (c + 0.5) * step), int(miny + (r + 0.5) * step)] < 128 else 0 for c in range(n)]
        for r in range(n)
    ]

    fmt_bits = [grid[8][c] for c in [0, 1, 2, 3, 4, 5, 7, 8]] + [grid[r][8] for r in [7, 5, 4, 3, 2, 1, 0]]
    fmt = 0
    for b in fmt_bits:
        fmt = (fmt << 1) | b
    fmt ^= 0b101010000010010
    mask = (fmt >> 10) & 7

    def is_fn(r: int, c: int) -> bool:
        if (r < 9 and c < 9) or (r < 9 and c >= n - 8) or (r >= n - 8 and c < 9) or r == 6 or c == 6:
            return True
        if n >= 25 and (n - 9 <= r <= n - 5) and (n - 9 <= c <= n - 5):
            return True
        return False

    def mask_bit(m: int, r: int, c: int) -> bool:
        return [
            (r + c) % 2 == 0,
            r % 2 == 0,
            c % 3 == 0,
            (r + c) % 3 == 0,
            ((r // 2) + (c // 3)) % 2 == 0,
            ((r * c) % 2) + ((r * c) % 3) == 0,
            (((r * c) % 2) + ((r * c) % 3)) % 2 == 0,
            (((r + c) % 2) + ((r * c) % 3)) % 2 == 0,
        ][m]

    bits: list[int] = []
    col, up = n - 1, True
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(n - 1, -1, -1) if up else range(n)
        for r in rows:
            for c in (col, col - 1):
                if not is_fn(r, c):
                    bits.append(grid[r][c] ^ (1 if mask_bit(mask, r, c) else 0))
        col -= 2
        up = not up

    def read_int(idx: int, k: int) -> tuple[int, int]:
        v = 0
        for j in range(k):
            v = (v << 1) | bits[idx + j]
        return v, idx + k

    mode, pos = read_int(0, 4)
    if mode != 4:
        return ""
    cnt, pos = read_int(pos, 8 if n < 40 else 16)
    return "".join(chr(read_int(pos + 8 * i, 8)[0]) for i in range(cnt))


def save_webp(raw_bytes: bytes, dest: Path, max_dim: int, quality: int = 84, preserve_alpha: bool = False) -> tuple[int, int, int]:
    """Resize if larger than max_dim and write optimized WebP, returning (w, h, bytes)."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(io.BytesIO(raw_bytes)) as im:
        im = ImageOps.exif_transpose(im)
        if preserve_alpha and im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA")
        elif preserve_alpha:
            im = im.convert("RGBA")
        else:
            im = im.convert("RGB")
        if max(im.size) > max_dim:
            im.thumbnail((max_dim, max_dim), Image.Resampling.BILINEAR if max(im.size) > 3000 else Image.Resampling.LANCZOS)
        im.save(dest, format="WEBP", quality=quality, alpha_quality=75, method=2)
        return im.size[0], im.size[1], dest.stat().st_size


def save_png(raw_bytes: bytes, dest: Path, max_dim: int | None = None) -> tuple[int, int, int]:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(io.BytesIO(raw_bytes)) as im:
        im = ImageOps.exif_transpose(im).convert("RGBA")
        if max_dim and max(im.size) > max_dim:
            im.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
        im.save(dest, format="PNG", optimize=True)
        return im.size[0], im.size[1], dest.stat().st_size


def get_rels(z: zipfile.ZipFile, slide_num: int) -> dict[str, str]:
    rpath = f"ppt/slides/_rels/slide{slide_num}.xml.rels"
    if rpath not in z.namelist():
        return {}
    r_root = ET.fromstring(z.read(rpath))
    return {r.attrib["Id"]: r.attrib["Target"].replace("../", "ppt/") for r in r_root}


def extract_students(z: zipfile.ZipFile) -> list[dict]:
    students: list[dict] = []
    student_id = 0

    for snum in (3, 4, 5):
        root = ET.fromstring(z.read(f"ppt/slides/slide{snum}.xml"))
        rmap = get_rels(z, snum)
        sp_tree = root.find(".//p:cSld/p:spTree", NS)
        avatars = []
        texts = []

        for ch in sp_tree:
            tag = ch.tag.split("}")[-1]
            if tag == "grpSp":
                xf = ch.find("p:grpSpPr/a:xfrm", NS)
                off, ext = xf.find("a:off", NS), xf.find("a:ext", NS)
                gx, gy = emu_to_px(off.attrib["x"]), emu_to_px(off.attrib["y"])
                gw, gh = emu_to_px(ext.attrib["cx"]), emu_to_px(ext.attrib["cy"])
                blip = ch.find(".//a:blip", NS)
                media_path = rmap.get(blip.attrib[R_EMBED]) if blip is not None else None

                found_lines = None
                for sp in ch.findall(".//p:sp", NS):
                    tx = sp.find("p:txBody", NS)
                    if tx is not None:
                        lines = [
                            "".join(t.text or "" for t in p.findall(".//a:t", NS)).strip()
                            for p in tx.findall("a:p", NS)
                        ]
                        lines = [l for l in lines if l]
                        if lines:
                            found_lines = lines
                            break

                if found_lines:
                    avatars.append((gx + gw / 2, gy + 67, media_path))
                    texts.append((gx + gw / 2, gy + 170, found_lines))
                else:
                    avatars.append((gx + gw / 2, gy + gh / 2, media_path))

            elif tag == "sp":
                tx = ch.find("p:txBody", NS)
                if tx is not None:
                    lines = [
                        "".join(t.text or "" for t in p.findall(".//a:t", NS)).strip()
                        for p in tx.findall("a:p", NS)
                    ]
                    lines = [l for l in lines if l]
                    if lines:
                        xf = ch.find("p:spPr/a:xfrm", NS)
                        off, ext = xf.find("a:off", NS), xf.find("a:ext", NS)
                        tx_x = emu_to_px(off.attrib["x"]) + emu_to_px(ext.attrib["cx"]) / 2
                        tx_y = emu_to_px(off.attrib["y"]) + emu_to_px(ext.attrib["cy"]) / 2
                        texts.append((tx_x, tx_y, lines))

        used = set()
        ordered_texts = sorted(texts, key=lambda t: (round(t[1] / 200), t[0]))
        for idx, (tx_x, tx_y, lines) in enumerate(ordered_texts):
            best = None
            best_d = 1e9
            for i, (ax, ay, _) in enumerate(avatars):
                if i in used:
                    continue
                dx = abs(ax - tx_x)
                dy = tx_y - ay
                if -20 <= dy <= 220 and dx < 60:
                    d = dx + abs(dy - 110)
                    if d < best_d:
                        best_d = d
                        best = i
            if best is None:
                raise RuntimeError(f"Unmatched student textbox on slide {snum}: {lines}")
            used.add(best)
            media_path = avatars[best][2]
            student_id += 1
            parsed = parse_student_lines(lines)
            slug = f"{student_id:02d}-{slugify(parsed['name'])}"
            avatar_rel = f"assets/img/avatars/{slug}.webp"
            save_webp(z.read(media_path), ROOT / avatar_rel, max_dim=420, quality=88, preserve_alpha=True)

            students.append({
                "id": student_id,
                "slug": slugify(parsed["name"]),
                "slide": snum,
                "row": (idx // 4) + 1,
                "col": (idx % 4) + 1,
                **parsed,
                "avatar": avatar_rel,
            })

    return students


def extract_spreads(z: zipfile.ZipFile, json_only: bool = False) -> tuple[list[dict], dict[str, str]]:
    """Extract Slides 6–19 spreads and deduplicate pastel watercolor textures."""
    texture_hashes: dict[str, str] = {}
    texture_map: dict[str, str] = {}
    spreads: list[dict] = []

    for snum in range(6, 20):
        print(f"Processing slide {snum}...", flush=True)
        root = ET.fromstring(z.read(f"ppt/slides/slide{snum}.xml"))
        rmap = get_rels(z, snum)
        sp_tree = root.find(".//p:cSld/p:spTree", NS)

        slug, title, subtitle = SPREAD_META[snum]
        bg_path = ""
        texts = []
        photos = []
        photo_idx = 0

        def handle_shape(
            sp_el: ET.Element,
            parent_x: float = 0.0,
            parent_y: float = 0.0,
            scale_x: float = 1.0,
            scale_y: float = 1.0,
            ch_off_x: float = 0.0,
            ch_off_y: float = 0.0,
        ) -> None:
            nonlocal bg_path, photo_idx
            xf = sp_el.find("p:spPr/a:xfrm", NS)
            if xf is None:
                return
            off, ext = xf.find("a:off", NS), xf.find("a:ext", NS)
            if off is None or ext is None:
                return
            x = parent_x + (emu_to_px(off.attrib["x"]) - ch_off_x) * scale_x
            y = parent_y + (emu_to_px(off.attrib["y"]) - ch_off_y) * scale_y
            w = emu_to_px(ext.attrib["cx"]) * scale_x
            h = emu_to_px(ext.attrib["cy"]) * scale_y

            tx = sp_el.find("p:txBody", NS)
            if tx is not None:
                paras = [
                    " ".join("".join(t.text or "" for t in p.findall(".//a:t", NS)).split())
                    for p in tx.findall("a:p", NS)
                ]
                paras = [p for p in paras if p]
                if paras:
                    texts.append({
                        "text": "\n\n".join(paras),
                        "xPct": round(x / SLIDE_W_PX * 100, 2),
                        "yPct": round(y / SLIDE_H_PX * 100, 2),
                        "wPct": round(w / SLIDE_W_PX * 100, 2),
                        "hPct": round(h / SLIDE_H_PX * 100, 2),
                    })
                    return

            blip = sp_el.find(".//a:blip", NS)
            if blip is None:
                return
            media_path = rmap.get(blip.attrib[R_EMBED])
            if not media_path:
                return

            # Full-bleed background texture detection
            if w > 780 and h > 1100 and x < 5 and y < 5:
                raw = z.read(media_path)
                digest = hashlib.sha256(raw).hexdigest()
                if digest not in texture_hashes:
                    t_idx = len(texture_hashes) + 1
                    tex_rel = f"assets/img/textures/watercolor-{t_idx}.webp"
                    if not json_only or not (ROOT / tex_rel).exists():
                        save_webp(raw, ROOT / tex_rel, max_dim=1400, quality=82, preserve_alpha=False)
                    texture_hashes[digest] = tex_rel
                bg_path = texture_hashes[digest]
                texture_map[media_path] = bg_path
                return

            photo_idx += 1
            is_hero = w >= 550 or (snum in (10, 12, 13, 15, 18, 19) and w >= 430 and y < 380)
            max_dim = 1500 if is_hero else 960
            quality = 84 if is_hero else 80
            out_rel = f"assets/img/spreads/slide-{snum:02d}/photo-{photo_idx:02d}.webp"
            if json_only and (ROOT / out_rel).exists():
                with Image.open(ROOT / out_rel) as im:
                    pw, ph = im.size
            else:
                pw, ph, _ = save_webp(z.read(media_path), ROOT / out_rel, max_dim=max_dim, quality=quality)

            photos.append({
                "src": out_rel,
                "width": pw,
                "height": ph,
                "isHero": bool(is_hero),
                "xPct": round(x / SLIDE_W_PX * 100, 2),
                "yPct": round(y / SLIDE_H_PX * 100, 2),
                "wPct": round(w / SLIDE_W_PX * 100, 2),
                "hPct": round(h / SLIDE_H_PX * 100, 2),
            })

        for ch in sp_tree:
            tag = ch.tag.split("}")[-1]
            if tag == "sp":
                handle_shape(ch)
            elif tag == "grpSp":
                xf = ch.find("p:grpSpPr/a:xfrm", NS)
                if xf is not None:
                    off, ext = xf.find("a:off", NS), xf.find("a:ext", NS)
                    ch_off, ch_ext = xf.find("a:chOff", NS), xf.find("a:chExt", NS)
                    gx = emu_to_px(off.attrib["x"]) if off is not None else 0.0
                    gy = emu_to_px(off.attrib["y"]) if off is not None else 0.0
                    gw = emu_to_px(ext.attrib["cx"]) if ext is not None else 0.0
                    gh = emu_to_px(ext.attrib["cy"]) if ext is not None else 0.0
                    cox = emu_to_px(ch_off.attrib["x"]) if ch_off is not None else 0.0
                    coy = emu_to_px(ch_off.attrib["y"]) if ch_off is not None else 0.0
                    cew = emu_to_px(ch_ext.attrib["cx"]) if ch_ext is not None else gw
                    ceh = emu_to_px(ch_ext.attrib["cy"]) if ch_ext is not None else gh
                    sx = (gw / cew) if cew else 1.0
                    sy = (gh / ceh) if ceh else 1.0
                else:
                    gx = gy = cox = coy = 0.0
                    sx = sy = 1.0
                for sub in ch.findall("p:sp", NS):
                    handle_shape(sub, gx, gy, sx, sy, cox, coy)

        # Order photos visually: hero first (if any), then top-to-bottom, left-to-right
        photos.sort(key=lambda p: (0 if p["isHero"] else 1, round(p["yPct"] / 12), p["xPct"]))

        spreads.append({
            "slide": snum,
            "chapter": snum - 5 if snum <= 18 else None,
            "kind": "reflection" if snum == 19 else "spread",
            "slug": slug,
            "title": title,
            "subtitle": subtitle,
            "background": bg_path,
            "texts": texts,
            "photos": photos,
        })

    return spreads, texture_map


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--json-only", action="store_true", help="Rebuild spreads.json without re-encoding existing images")
    args = parser.parse_args()

    if not PPTX_PATH.exists():
        raise FileNotFoundError(f"Missing presentation: {PPTX_PATH}")

    DATA_DIR.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(PPTX_PATH, "r") as z:
        if not args.json_only:
            # 1. Cover assets (Slide 1)
            save_webp(z.read("ppt/media/image1.png"), IMG_DIR / "cover/bg-sky.webp", max_dim=1600, quality=85)
            save_webp(z.read("ppt/media/image2.png"), IMG_DIR / "cover/bg-peach.webp", max_dim=1600, quality=85, preserve_alpha=True)
            save_webp(z.read("ppt/media/image3.png"), IMG_DIR / "cover/batch-collage.webp", max_dim=1400, quality=88, preserve_alpha=True)

            # 2. Pixel arrow SVG (Slide 3)
            arrow_dest = IMG_DIR / "avatars/pixel-arrow.svg"
            arrow_dest.parent.mkdir(parents=True, exist_ok=True)
            arrow_dest.write_bytes(z.read("ppt/media/image4.svg"))

            # 3. Students (Slides 3–5)
            print("Extracting cover & 44 students...", flush=True)
            students = extract_students(z)
        else:
            students = json.loads((DATA_DIR / "students.json").read_text("utf-8"))["students"]

        # 4. Spreads (Slides 6–19)
        spreads, texture_map = extract_spreads(z, json_only=args.json_only)

        # 5. Slide 20 Crest & YouTube QR
        qr_bytes = z.read("ppt/media/image218.png")
        if not args.json_only:
            save_png(z.read("ppt/media/image217.png"), IMG_DIR / "crest-62f.png", max_dim=768)
            save_png(qr_bytes, IMG_DIR / "youtube-qr.png", max_dim=380)
        youtube_url = decode_qr_from_bytes(qr_bytes)

        # Slide 20 also uses image210.png background; check deduplicated texture
        bg20_raw = z.read("ppt/media/image210.png")
        bg20_digest = hashlib.sha256(bg20_raw).hexdigest()
        finale_bg = texture_map.get("ppt/media/image210.png", "")
        if not finale_bg:
            # Find matching hash or save
            for sp in spreads:
                if sp["slide"] == 19:
                    finale_bg = sp["background"]
                    break

    students_json = DATA_DIR / "students.json"
    students_json.write_text(json.dumps({"batch": "CSE Batch 62_F", "term": "Golden Summer 222", "years": "2022-2026", "count": len(students), "students": students}, indent=2, ensure_ascii=False), encoding="utf-8")

    spreads_payload = {
        "cover": {
            "slide": 1,
            "department": "Department Of CSE",
            "term": "Golden Summer 222",
            "title": "Section-F",
            "years": "2022-2026",
            "centerQuote": "To beyond and more",
            "leftQuote": "The destination mattered… but the side quests made it worth it.",
            "rightQuote": "The real gains were the friends we made along the way!",
            "layers": {
                "sky": "assets/img/cover/bg-sky.webp",
                "peach": "assets/img/cover/bg-peach.webp",
                "collage": "assets/img/cover/batch-collage.webp",
            },
        },
        "signature": {
            "slide": 2,
            "title": "Signature",
            "backgroundColor": "#F0F5E1",
        },
        "spreads": spreads,
        "finale": {
            "slide": 20,
            "title": "The End",
            "crest": "assets/img/crest-62f.png",
            "qrImage": "assets/img/youtube-qr.png",
            "youtubeLabel": "Youtube Link",
            "youtubeUrl": youtube_url,
            "background": finale_bg,
        },
    }
    spreads_json = DATA_DIR / "spreads.json"
    spreads_json.write_text(json.dumps(spreads_payload, indent=2, ensure_ascii=False), encoding="utf-8")

    total_bytes = sum(p.stat().st_size for p in ASSETS_DIR.rglob("*") if p.is_file())
    total_files = sum(1 for p in ASSETS_DIR.rglob("*") if p.is_file())
    spread_photo_count = sum(len(s["photos"]) for s in spreads)
    print(f"Extracted {len(students)} students, {len(spreads)} spreads ({spread_photo_count} photos).")
    print(f"Decoded YouTube QR URL: {youtube_url}")
    print(f"Total assets written: {total_files} files, {total_bytes / 1024 / 1024:.2f} MB (down from 149.29 MB raw).")


if __name__ == "__main__":
    main()
