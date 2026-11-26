#!/usr/bin/env python3
"""Draw the Inspection Pal home-screen icons."""

import struct
import zlib
from pathlib import Path

INK = (30, 26, 22, 255)
CREAM = (243, 239, 230, 255)
GREEN = (31, 107, 74, 255)
CLEAR = (0, 0, 0, 0)


def in_round_rect(x: float, y: float, size: int, radius: int) -> bool:
    if x < 0 or y < 0 or x >= size or y >= size:
        return False
    if radius <= x < size - radius or radius <= y < size - radius:
        return True
    for cx, cy in (
        (radius, radius),
        (size - 1 - radius, radius),
        (radius, size - 1 - radius),
        (size - 1 - radius, size - 1 - radius),
    ):
        if (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius:
            return True
    return False


def point_in_tri(px: float, py: float, a: tuple[float, float], b: tuple[float, float], c: tuple[float, float]) -> bool:
    def sign(p1: tuple[float, float], p2: tuple[float, float], p3: tuple[float, float]) -> float:
        return (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1])

    point = (px, py)
    b1 = sign(point, a, b) < 0
    b2 = sign(point, b, c) < 0
    b3 = sign(point, c, a) < 0
    return b1 == b2 == b3


def house_color(nx: float, ny: float) -> tuple[int, int, int, int] | None:
    roof = point_in_tri(nx, ny, (0.18, 0.46), (0.50, 0.20), (0.82, 0.46))
    body = 0.26 <= nx <= 0.74 and 0.42 <= ny <= 0.78
    door = 0.44 <= nx <= 0.56 and 0.56 <= ny <= 0.78
    if door and body:
        return GREEN
    if roof or body:
        return CREAM
    return None


def render(size: int, maskable: bool) -> bytes:
    radius = 0 if maskable else int(size * 0.22)
    pad = 0.18 if maskable else 0.1
    rows: list[bytes] = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            color = INK if maskable or in_round_rect(x + 0.5, y + 0.5, size, radius) else CLEAR
            if color[3]:
                nx = ((x + 0.5) / size - pad) / (1 - 2 * pad)
                ny = ((y + 0.5) / size - pad) / (1 - 2 * pad)
                if 0 <= nx <= 1 and 0 <= ny <= 1:
                    house = house_color(nx, ny)
                    if house:
                        color = house
            row.extend(color)
        rows.append(bytes(row))
    return b"".join(rows)


def chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def write_png(path: Path, size: int, maskable: bool) -> None:
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(render(size, maskable), 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


if __name__ == "__main__":
    public = Path(__file__).resolve().parents[1] / "public"
    write_png(public / "pwa-192.png", 192, False)
    write_png(public / "pwa-512.png", 512, False)
    write_png(public / "pwa-maskable-512.png", 512, True)
    print("wrote icons")
