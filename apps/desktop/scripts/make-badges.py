# Writes static/badge.png + static/badge-grey.png (Windows taskbar overlay dots). Colours = tokens danger / offline.
import struct
import sys
import zlib


def png(path, rgb):
    n = 32
    rows = b""
    for y in range(n):
        rows += b"\x00"
        for x in range(n):
            d = ((x - 15.5) ** 2 + (y - 15.5) ** 2) ** 0.5
            a = 255 if d < 14 else (int(255 * (15 - d)) if d < 15 else 0)
            rows += bytes(rgb) + bytes([max(0, a)])

    def ch(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", n, n, 8, 6, 0, 0, 0)) + ch(b"IDAT", zlib.compress(rows)) + ch(b"IEND", b""))


out = sys.argv[1]
png(f"{out}/badge.png", (0xC4, 0x2B, 0x2B))
png(f"{out}/badge-grey.png", (0x9C, 0xA3, 0xAF))
