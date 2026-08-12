#!/usr/bin/env python3
"""
Generate the PWA icon set.

No image libraries are available in this environment, so the icons are
rasterised here and encoded as PNG with nothing but `zlib` and `struct` from
the standard library. That keeps icon generation reproducible and dependency
free — running this script is the only step needed to regenerate them.

The mark is the same flask glyph used in the app shell: a rounded-square plate
in the brand teal with the flask drawn through it, supersampled 4x for clean
edges at every size.
"""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public"

BG = (13, 17, 23)          # --c-bg dark, so the icon sits well on any home screen
PLATE = (20, 116, 135)     # brand accent
INK = (255, 255, 255)

SS = 4  # supersampling factor


def rounded_rect(x, y, w, h, r, px, py):
    """Signed containment test for a rounded rectangle."""
    if px < x or px > x + w or py < y or py > y + h:
        return False
    # Corner regions
    for cx, cy in ((x + r, y + r), (x + w - r, y + r), (x + r, y + h - r), (x + w - r, y + h - r)):
        if (px < x + r or px > x + w - r) and (py < y + r or py > y + h - r):
            in_this_corner = (px < x + r) == (cx < x + w / 2) and (py < y + r) == (cy < y + h / 2)
            if in_this_corner:
                return (px - cx) ** 2 + (py - cy) ** 2 <= r * r
    return True


def _seg(u, v, x1, y1, x2, y2, half):
    """Distance test against a thick line segment — the whole glyph is strokes."""
    dx, dy = x2 - x1, y2 - y1
    length2 = dx * dx + dy * dy
    if length2 == 0:
        t = 0.0
    else:
        t = ((u - x1) * dx + (v - y1) * dy) / length2
        t = max(0.0, min(1.0, t))
    px, py = x1 + t * dx, y1 + t * dy
    return (u - px) ** 2 + (v - py) ** 2 <= half * half


def flask_mask(px, py, size):
    """
    The flask glyph in a 0..1 unit square, built from stroked segments so the
    neck, the slanted body and the flat base all join cleanly at their corners
    (round caps fall out of the distance test for free).
    """
    u = px / size
    v = py / size
    half = 0.030

    NECK_TOP, SHOULDER, BASE = 0.20, 0.44, 0.80
    NECK_L, NECK_R = 0.405, 0.595
    BASE_L, BASE_R = 0.175, 0.825

    return (
        # neck cap
        _seg(u, v, 0.375, NECK_TOP, 0.625, NECK_TOP, half)
        # neck verticals
        or _seg(u, v, NECK_L, NECK_TOP, NECK_L, SHOULDER, half)
        or _seg(u, v, NECK_R, NECK_TOP, NECK_R, SHOULDER, half)
        # slanted body walls
        or _seg(u, v, NECK_L, SHOULDER, BASE_L, BASE, half)
        or _seg(u, v, NECK_R, SHOULDER, BASE_R, BASE, half)
        # flat base
        or _seg(u, v, BASE_L, BASE, BASE_R, BASE, half)
        # fill line across the lower body
        or _seg(u, v, 0.268, 0.665, 0.732, 0.665, half * 0.85)
    )


def render(size, maskable=False):
    """Returns a flat RGB bytearray for one icon at `size` pixels."""
    hi = size * SS
    # Maskable icons must survive a circular crop, so the plate fills the
    # canvas and the glyph sits inside the safe zone.
    inset = 0 if maskable else int(hi * 0.075)
    radius = hi * 0.5 if maskable else hi * 0.225
    plate_w = hi - inset * 2

    glyph = hi * (0.56 if maskable else 0.66)
    gx = (hi - glyph) / 2
    gy = (hi - glyph) / 2

    rows = []
    for y in range(hi):
        row = bytearray()
        for x in range(hi):
            if rounded_rect(inset, inset, plate_w, plate_w, radius, x + 0.5, y + 0.5):
                if flask_mask(x + 0.5 - gx, y + 0.5 - gy, glyph):
                    row += bytes(INK)
                else:
                    row += bytes(PLATE)
            else:
                row += bytes(BG if maskable else BG)
        rows.append(row)

    # Box-downsample the supersampled buffer.
    out = bytearray()
    for y in range(size):
        for x in range(size):
            r = g = b = 0
            for dy in range(SS):
                src = rows[y * SS + dy]
                for dx in range(SS):
                    i = (x * SS + dx) * 3
                    r += src[i]
                    g += src[i + 1]
                    b += src[i + 2]
            n = SS * SS
            out += bytes((r // n, g // n, b // n))
    return out


def write_png(path, size, pixels):
    """Minimal PNG writer: 8-bit RGB, one IDAT, filter type 0."""
    raw = bytearray()
    stride = size * 3
    for y in range(size):
        raw.append(0)
        raw += pixels[y * stride : (y + 1) * stride]

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    path.write_bytes(png)
    print(f"  {path.name}  {len(png) / 1024:.1f} KB")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    print("Generating icons…")
    for size in (192, 512):
        write_png(OUT / f"icon-{size}.png", size, render(size))
    write_png(OUT / "icon-512-maskable.png", 512, render(512, maskable=True))
    write_png(OUT / "apple-touch-icon.png", 180, render(180))


if __name__ == "__main__":
    main()
