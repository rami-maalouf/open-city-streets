"""Small metal badge strokes in the same vertex-colour batch as the car trim."""

from math import hypot

from geometry import Z

# each pair is one point in a ten-unit square, reading from left to right.
GLYPHS = {
    "P": ("00 09 79 98 86 75 05",),
    "O": ("10 80 91 98 89 19 08 01 10",),
    "R": ("00 09 79 98 86 75 05", "55 90"),
    "S": ("99 19 08 06 15 85 94 91 80 00",),
    "C": ("99 19 08 01 10 90",),
    "H": ("00 09", "05 95", "99 90"),
    "E": ("99 09 00 90", "05 75"),
    "G": ("99 19 08 01 10 80 91 95 55",),
    "T": ("09 99", "59 50"),
    "3": ("09 89 98 96 85 94 91 80 00", "25 85"),
    "6": ("89 19 08 01 10 80 91 94 85 05",),
    "8": ("15 06 08 19 89 98 96 85 94 91 80 10 01 04 15", "15 85"),
    "9": ("95 15 06 08 19 89 98 91 80 10",),
    "1": ("28 59 50",),
    "A": ("00 39 69 90", "13 73"),
    "B": ("00 09 79 98 86 75 84 91 80 00", "05 75"),
    "M": ("00 09 55 99 90",),
    "V": ("09 40 60 99",),
    "W": ("09 10 55 80 99",),
    " ": (),
}


def lettering(
    part,
    text,
    centre,
    width,
    height,
    colour=0xD9DFE5,
    *,
    front=False,
    slope=0,
    italic=0,
):
    x, y, z = centre
    advance = width / len(text)
    glyph = min(advance * 0.78, height * 1.65)
    sign = 1 if front else -1
    thickness = min(height * 0.072, glyph * 0.09)

    def point(u, v):
        return (x + sign * (u + italic * v), y + v, z + v * slope)

    for i, letter in enumerate(text):
        mid = (i + 0.5) * advance - width / 2
        for stroke in GLYPHS[letter]:
            previous = None
            for px, py in stroke.split():
                u = mid + (int(px) / 9 - 0.5) * glyph
                v = (int(py) / 9 - 0.5) * height
                if previous and previous != (u, v):
                    a, b = previous
                    scale = thickness / hypot(u - a, v - b)
                    dx, dy = (u - a) * scale, (v - b) * scale
                    part.polygon(
                        [
                            point(a - dx - dy, b - dy + dx),
                            point(u + dx - dy, v + dy + dx),
                            point(u + dx + dy, v + dy - dx),
                            point(a - dx + dy, b - dy - dx),
                        ],
                        sign * Z,
                        colour,
                    )
                previous = u, v
