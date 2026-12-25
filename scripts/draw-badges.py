# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow"]
# ///
"""Sews the four team badges: uv run scripts/draw-badges.py

A badge is 200 wide and 230 tall, with 0 0 in its middle. First come the drawings: every badge is a
few dozen pieces, each with a colour, a shape and the way its stitches run. Then the pieces are sewn
on the cloth thread by thread, and last the light falls on them. The seed is fixed: the same badges
every time.
"""

from itertools import pairwise
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree

OUT = Path(__file__).parent.parent / 'apps/web/kit'
SUN = np.array([-0.55, -0.587, 0.594])  # the way to the light: left, up, and out of the picture
WHITE, CREAM = '#f2efe5', '#f9eacb'


# --- shapes ---


def measure(line: np.ndarray) -> np.ndarray:
    """How far along the line each of its points is."""
    return np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]


def even(line: np.ndarray, count: int) -> np.ndarray:
    """The same line with this many points, all equally far apart."""
    along = measure(line)
    at = np.linspace(0, along[-1], count)
    return np.c_[np.interp(at, along, line[:, 0]), np.interp(at, along, line[:, 1])]


def ahead(line: np.ndarray) -> np.ndarray:
    """Which way the line is going at each of its points."""
    way = np.gradient(line, axis=0)
    return way / np.hypot(*way.T)[:, None]


def lath(points: list) -> np.ndarray:
    """A smooth line through a few points, the way a thin strip of wood bends round nails."""
    points = np.array(points, float)
    along = measure(points)
    return CubicSpline(along, points)(np.linspace(0, along[-1], int(along[-1] * 2) + 2))


def bend(text: str | np.ndarray) -> np.ndarray:
    """A line written as "x y, x y". It bends from point to point and turns a corner at a |."""
    if not isinstance(text, str):
        return text
    line, last = [], []
    for run in text.split('|'):
        points = last + [point.split() for point in run.split(',') if point.strip()]
        if len(points) > 1:
            line.append(lath(points))
        last = points[-1:]
    return np.concatenate(line)


def outline(text: str | np.ndarray) -> np.ndarray:
    """A closed shape. Text that starts and ends on the middle line is only the right half of it."""
    line = bend(text)
    if not isinstance(text, str):
        return line
    if np.abs(line[[0, -1], 0]).max() < 0.01:
        return np.concatenate([line, line[::-1] * [-1, 1]])
    return bend(f'{text}, {text.replace("|", ",").split(",")[0]}')


def blade(line: str | np.ndarray, width: float, root=0.5, tip=0.42, cut=(0, 1)) -> np.ndarray:
    """A shape round a line: a feather, a horn, a whisker. root and tip say how pointed its ends are
    (0 is cut off straight), and cut keeps only a part of it."""
    line, t = even(bend(line), 400), np.linspace(0, 1, 400)
    wide = t**root * (1 - t) ** tip
    side = ahead(line)[:, ::-1] * [-1, 1] * (wide / wide.max() * width / 2)[:, None]
    keep = (t >= cut[0]) & (t <= cut[1])
    return np.concatenate([(line + side)[keep], (line - side)[keep][::-1]])


def disc(x: float, y: float, r: float) -> np.ndarray:
    """A circle."""
    t = np.linspace(0, 2 * np.pi, 90)
    return np.c_[x + r * np.cos(t), y + r * np.sin(t)]


SHIELD = outline('0 -114.4, 50 -112, 98.6 -104 | 98.6 -64, 96.5 -20, 77 38, 42 83, 0 114.4')


# --- drawings ---


def hawk(p: 'Patch', small: bool) -> None:
    blue, navy, sky, orange, peach = '#1d3fb5', '#0f1c5c', '#5a83f4', '#ff7b1c', '#ffb070'
    # the harbour: waves made of rings, and each wave hides a part of the one behind it
    for x, y in () if small else ((56, 46), (33, 58), (46, 72), (20, 76), (31, 92), (8, 94)):
        for r, colour in ((15.5, sky), (12.6, navy), (9.6, sky), (6.7, navy), (3.8, sky)):
            p.sew(colour, disc(x, y, r), disc(x, y, r - 1), lift=0.8)
    # tail
    tail = ('9 40, 17.5 61, 28 82', '5 42, 9 66, 14.5 91', '0 42, 0 97')
    for line in tail[::2] if small else tail:
        end = {'width': 24 if small else 15.5, 'slant': 40, 'tip': 0.32}
        p.feather(orange, line, rim=navy, **end)
        p.feather(navy, line, cut=(0.74, 0.85), grow=0.3, **end)
        p.feather(WHITE, line, cut=(0.85, 1), grow=0.3, **end)
    # wings: long feathers, a row of shorter ones on top, and a row of shorter still
    many, wide = (5, 29) if small else (10, 15)
    roots = even(bend('42 -62, 34 -44, 24 -20, 12 8'), many)
    tips = even(bend('77 -94, 85.5 -80, 87 -62, 79.5 -24, 61.5 11, 38 39, 26 50'), many)
    bow = (roots + tips) / 2 + (tips - roots)[:, ::-1] * [0.1, -0.1]
    lines = [lath(points) for points in zip(roots, bow, tips)]
    rows = ((WHITE, 1, navy), (sky, 0.6, navy), (navy, 0.34, sky))
    for colour, part, rim in rows[: 1 if small else 3]:
        for line in reversed(lines[part < 1 :]):
            line = line[: int(len(line) * part)]
            p.feather(colour, line, wide * (0.65 + 0.35 * part), rim=rim, lift=1.9)
    if small:  # one blue piece instead of the rows on top
        cover = (
            '8 24, 23 12, 38 -4, 49 -22, 56 -40, 61 -58, 64 -76, 63 -94 | 44 -76, 22 -32, 4 12 |'
        )
        p.sew(sky, cover, '14 18, 42 -20, 63 -80', 60, fold=True, rim=navy, lift=1.8)
    arm = '4 12, 12 -8, 22 -32, 32 -56, 44 -76, 63 -94 | 53 -74, 42 -44, 31 -18, 18 10 |'
    p.sew(WHITE, arm, '10 10, 26 -28, 44 -64, 62 -92', 62, rim=navy, lift=2)
    # body
    p.sew(WHITE, '0 -30, 18 -26 | 21 -4, 16 28, 0 52', slant=32, stitch=14, rim=navy, lift=1.9)
    for y, w in () if small else ((0, 14.8), (11, 14.4), (22, 12.6), (33, 9.4)):
        bar = f'{w} {y - 8}, {w * 0.6} {y - 1.5}, 0 {y + 3.5}, {w * -0.6} {y - 1.5}, {-w} {y - 8}'
        p.feather(blue, bar, 5, 90, root=0.4, tip=0.4, lift=1.1)
    # head: a dark hood, a white ruff, and a white brow low over the eye
    if small:
        p.bigger(1.25, -78)
    hood = '0 -89, 11 -88, 21 -82 | 30 -74 | 28 -58, 25 -48 | 32 -33 | 22 -36 | 22 -19 | 13 -27'
    p.sew(navy, f'{hood} | 8 -8 | 0 -18', slant=35, rim=navy, lift=2.2)
    ruff = (
        '0 -38 | 8 -42, 16 -43 | 25 -48 | 31 -34 | 21 -37.5 | 21 -21 | 12.5 -29 | 7.6 -10 | 0 -20'
    )
    p.sew(WHITE, ruff, slant=20, lift=1.4)
    for line in () if small else ('0 -85, 0 -68', '9 -84, 6.6 -70.5', '17 -80, 14.5 -73.2'):
        p.feather(sky, line, 3.8, root=0.6, tip=0.8, lift=0.9)
    p.sew(orange, disc(17.4, -56.4, 6), disc(17.4, -56.4, 2.4), lift=1)
    p.sew(navy, disc(16.7, -55.6, 2.6), lift=1)
    p.sew(WHITE, '0.5 -57, 12 -67, 31 -77 | 29.5 -69 | 18 -60, 5 -49 |', slant=72, lift=1.9)
    beak = '0 -65, 5 -61.5, 9.4 -52 | 8.6 -44.5, 5.6 -36, 0 -21'
    p.sew(orange, beak, slant=70, rim=navy, lift=2.8)
    if not small:
        p.sew(peach, '0 -60 | 2.6 -53, 2.8 -45, 0 -30', slant=70, lift=1)
        p.feather(navy, '4.7 -53.2, 6.1 -49.8', 2, 90, lift=0.6)


def panther(p: 'Patch', small: bool) -> None:
    black, coal, grey, gold, amber = '#15161b', '#444652', '#a3a6b5', '#f5b921', '#c8850f'
    # the plateau: a flat top, a cliff on both sides, and a layer of its rock
    hill = '0 -96, 40 -95.5, 70 -93 | 73 -76 | 85.5 -62 | 84 -20, 76 16, 60 48, 36 76, 0 97'
    p.sew(gold, hill, '-80 0, 80 0', 0, fold=False, stitch=16, lift=0.7)
    if not small:
        rock = '-63 -86, 0 -89, 63 -86 | 66 -71 | 78.5 -58 | 77 -20, 69 14'
        p.sew(amber, blade(rock, 2.6, 0, 0), rock, 75, lift=0.6)
    # head
    skull = (
        '0 -50, 12 -51, 25 -55 | 32 -69, 43 -80, 54 -80, 60 -69, 60 -43 | 66 -27, 69.5 -8, 70 13'
    )
    jaw = '64 12, 60 8 | 64 20, 62 35 | 56 32, 52 27 | 53 40, 48 54 | 40 68, 27 80, 13 88, 0 89'
    p.sew(black, f'{skull} | {jaw}', slant=9, stitch=0 if small else 18, lift=2.4)
    ear = '35 -53, 39 -66, 47 -73, 54 -67, 55 -49 | 46 -42, 39 -47 |'
    p.sew(coal, ear, '46 -80, 46 -40', 60, fold=True, lift=0.9)
    fur = '19 14, 46 8, 66 -14 | 67 4 | 57 1 | 60 26 | 50 20 | 50 42 | 45 48 | 40 32, 30 20 |'
    p.sew(coal, fur, '19 14, 44 18, 64 -4', 60)
    if not small:
        p.feather(coal, '3 -14, 7 -32, 17 -47', 9, root=0.8, tip=0.8)
        p.feather(coal, '22 -36, 30 -44, 37 -49', 5, root=0.8, tip=0.8)
    p.sew(coal, '3 -8 | 8 4, 11 14, 18 24 | 9 21 | 4 10 |', slant=40)
    # nose, muzzle and chin
    p.sew(grey, '0 26, 10 25, 17 28 | 14 36, 6 41, 0 43', slant=80)
    p.sew(black, '6 35 | 9 31, 15 31 | 12 36 |', lift=0.8)
    lip = '2 46, 10 42, 17 31 | 28 32, 37 40, 40 50, 34 60, 19 63, 6 58, 2 53 |'
    p.sew(coal, lip, '0 46, 24 48, 44 54', 65, lift=2)
    p.sew(coal, '0 67.5, 9 68.5, 17 74 | 9 73, 0 72', slant=80, lift=1)
    if not small:
        for x, y in ((18, 46), (27, 43), (22, 54), (31, 51)):
            p.sew(black, disc(x, y, 1.5), lift=0.5)
        for whisker in ('30 45, 48 40, 69 42', '32 50, 50 49, 66 55', '31 55, 44 58, 56 67'):
            p.feather(grey, whisker, 1.8, 30, root=0.1, tip=0.6, lift=1)
    # eyes: gold, and nearly closed on top by a heavy lid
    brow = '6 -9 | 13 -23, 31 -34, 61 -33 | 46 -25, 28 -21, 13 -9 |'
    p.sew(coal, brow, '8 -9, 20 -23, 38 -29, 60 -32', 75)
    if small:
        p.bigger(1.18, -4)
    p.sew(amber, '12 2, 24 -9, 38 -14, 51 -15 | 47 -4, 36 5, 24 7 |', lift=0.8)
    p.sew(gold, disc(33, -4.5, 9.4), disc(33, -4.5, 4), lift=1)
    p.sew(black, disc(32.5, -5.5, 4.6), lift=0.8)
    p.sew(grey, disc(30, -8, 1.6), lift=1)
    lid = '7 4 | 22 -12, 38 -19, 58 -20 | 52 -14 | 38 -13, 24 -7, 13 3 |'
    p.sew(black, lid, '8 2, 24 -10, 40 -16, 56 -17', 75, lift=1.8)


def turtle(p: 'Patch', small: bool) -> None:
    deep, sea, coral, stream = '#054640', '#45c4b2', '#ff8a66', '#23a093'
    # the delta: a river that comes down from the top and splits, and splits again
    delta = (
        ('50 -42, 64 -32, 78 -30, 100 -38', 4.5),
        ('59 4, 66 18, 78 26, 94 26', 4.5),
        ('61 22, 59 40, 60 54, 66 68', 4.5),
        ('44 -50, 57 -26, 69 -7, 83 4, 100 6', 6.5),
        ('36 -50, 50 -24, 58 4, 62 28, 72 48, 84 58', 6.5),
        ('12 66, 24 74, 40 76, 60 72', 4.5),
        ('2 60, 9 80, 20 92, 34 94', 5),
    )
    for line, wide in () if small else delta:
        p.feather(stream, line, wide, 25, root=0, tip=0.15, fold=False, lift=0.7)
    # legs, tail and head
    leg = '20 -36, 36 -60, 60 -78, 84 -85 | 78 -66, 62 -50, 51 -32, 43 -10'
    p.sew(CREAM, leg, '28 -18, 50 -52, 84 -85', 60, fold=True, rim=deep, lift=1.8)
    p.sew(CREAM, '30 40, 44 45, 54 56 | 45 64, 32 64, 20 56', slant=60, fold=True, rim=deep)
    p.sew(CREAM, '0 66, 6 66 | 4 80, 0 90', slant=60, rim=deep)
    head = '0 -96, 7 -94, 13 -83, 12.5 -72 | 9.5 -61, 10.5 -44 | 0 -44'
    p.sew(CREAM, head, slant=50, rim=deep, lift=2.2)
    if not small:
        p.feather(coral, '0 -91, 0 -46', 4, root=0.4, tip=0.1, lift=1)
        p.feather(deep, '4 -91, 6 -76, 5 -48', 2, 15, root=0.4, tip=0.2, lift=0.8)
        for x, y, r in ((68, -73, 5), (57, -66, 5.5), (46, -56, 5.5), (61, -57, 3.6), (51, -46, 4)):
            spot = f'{x - 0.8 * r} {y + 0.6 * r}, {x + 0.8 * r} {y - 0.6 * r}'
            p.feather(coral, spot, 1.4 * r, 90, tip=0.5, lift=1)
    p.feather(deep, '9.9 -86.4, 11.3 -79.6', 6 if small else 4.2, 90, tip=0.5, lift=1)
    # shell: a ring of plates round the edge, four on each side and five down the middle
    edge = '0 -50, 20 -48.5, 40 -32, 50 -4, 47 24, 34 50, 14 68, 0 72'
    p.sew(deep, edge, slant=30, stitch=8, rim=deep, lift=2.4)
    ring = '0 -45.2, 6 -45, 18.5 -42.8, 36 -28, 45 -3, 42 22, 30 46, 13 61.8, 5 65.8, 0 66.4'
    many, gap = (1, 0) if small else (11, 0.05)
    for i in range(many):
        part = ((i + gap) / many, (i + 1 - gap) / many)
        p.feather(coral, ring, 10.2, 90, root=0, tip=0, cut=part, lift=1.8)
    for plate in (
        '7.5 -39.5, 17 -38, 32 -24, 36.7 -14 | 14 -10 | 7.5 -20 | 12 -29 |',
        '36.7 -14, 40 -2, 39.6 8 | 14 10 | 7.5 0 | 14 -10 |',
        '39.6 8, 37 20, 32.6 31 | 12 29.5 | 7.5 20 | 14 10 |',
        '32.6 31, 26 42, 11 57, 7.5 58.5 | 10 48 | 7.5 39 | 12 29.5 |',
    ):
        p.sew(sea, plate, grow=-0.7 - small, lift=2)
        if not small:
            p.sew(deep, plate, grow=-3.4, lift=1)
            p.sew(CREAM, plate, slant=0, grow=-4.6, lift=1.8)
    for top, low, wide in ((-38, -20, 12), (-20, 0, 14), (0, 20, 14), (20, 39, 12), (39, 57, 10)):
        plate = f'0 {top}, 7.5 {top} | {wide} {(top + low) / 2} | 7.5 {low} | 0 {low}'
        p.sew(CREAM, plate, grow=-0.7 - small, lift=2.2)
        if not small:
            p.sew(coral, plate, slant=45, grow=-3.2, lift=1.4)
            p.sew(deep, plate, grow=-5.8, lift=1)


def ibex(p: 'Patch', small: bool) -> None:
    wine, rose, berry, ice = '#4a0a20', '#cf4d76', '#b03a62', '#bfe6ff'
    if not small:
        # a peak, its side in the shade, and snow
        p.sew(
            berry, '52 6 | 92 46 | 40 90 | 8 100 | 12 58 |', '52 6, 20 60', 80, stitch=14, lift=0.7
        )
        shade = '52 6 | 92 46 | 40 90 | 57 60 | 50 42 | 57 24 |'
        p.sew(wine, shade, '52 6, 84 46', 80, stitch=14, lift=0.7)
        snow = '52 6 | 71 23 | 66 28 | 61 25 | 57 34 | 51 27 | 45 36 | 41 29 | 34 33 | 34 26 |'
        p.sew(ice, snow, '52 6, 52 30', 55, fold=True, lift=1.2)
    ear = '18 -16 | 40 -29, 64 -26 | 50 -9, 34 -3, 18 -3 |'
    p.sew(WHITE, ear, '16 -8, 38 -15, 64 -26', 60, fold=True, rim=wine)
    p.sew(rose, '27 -12 | 41 -22, 57 -23 | 46 -12, 34 -8 |', lift=0.8)
    # horns, ring by ring, and the rings get shorter towards the tip
    horn, wide = '11 -28, 15 -56, 30 -79, 54 -89, 76 -79, 83 -60', 27 if small else 21
    p.feather(wine, horn, wide, 90, root=0, tip=0.6, rim=wine)
    for a, b in pairwise(1 - np.linspace(1, 0, 9 if small else 14) ** 1.15):
        part = (a + 0.08 * (b - a), a + (0.75 if small else 0.82) * (b - a))
        p.feather(ice, horn, wide + 2.5, 90, root=0, tip=0.6, cut=part, lift=2.2)
    # beard, then the face: white down the front, in shade on both sides
    if small:
        p.bigger(1.1, 25)
    beard = '0 62, 8 62 | 8 72, 0 82' if small else '0 62, 8 62 | 9 82, 0 100'
    p.sew(WHITE, beard, slant=20, rim=wine)
    face = '0 -37, 12 -36, 21 -29, 25 -16 | 22 -3, 15 22, 11 42 | 12.5 52, 10.5 62, 5 68, 0 69'
    p.sew(ice, face, slant=40, rim=wine, lift=2.2)
    front = '0 -37, 7 -36.5 | 13 -25, 9 -4, 5.5 24, 6 40 | 9.5 47, 8 54, 0 58'
    p.sew(WHITE, front, slant=65)
    if not small:
        p.feather(ice, '4 66, 5 82, 0 98', 3, 30, root=0.3, tip=0.6, lift=0.9)
        p.sew(rose, '0 -31 | 4.6 -20 | 0 8', slant=60, lift=1)
        p.feather(wine, '9.8 -5, 9.2 8, 6.6 28', 2.6, 15, root=0.05, tip=0.6, lift=0.8)
        p.sew(wine, '0 58, 0.9 58 | 0.9 64 | 6 66.5 | 0 66.5', lift=0.6)
    eye = '9 -4, 14 -13.5, 25.5 -18 | 24.5 -10, 18 -4.5 |'
    p.sew(wine, eye, grow=1.2 if small else 0, lift=1.2)
    p.sew(WHITE, disc(17.4, -12, 1.5), lift=0.8)
    p.sew(wine, '2.5 61, 5 55.5, 11 52 | 11 57, 7 61.5 |', lift=0.8)


# what draws each badge, the colour of its cloth and the colour of its border
BADGES = {
    'haw': (hawk, '#1d3fb5', '#ff7b1c'),
    'pan': (panther, '#1b1c21', '#f5b921'),
    'del': (turtle, '#0b7d73', '#ff8a66'),
    'sum': (ibex, '#8c1d40', '#abdcfb'),
}


# --- stitches ---


def light(colour: str) -> np.ndarray:
    """A hex colour as amounts of light, which is what adds and multiplies the way thread does."""
    c = np.array([int(colour[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def screen(c: np.ndarray) -> np.ndarray:
    """The way back: amounts of light to what a screen wants."""
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def round_top(x: np.ndarray) -> np.ndarray:
    """Half a circle: 0 at -1 and 1, and 1 in the middle. Threads and edges have this shape."""
    return np.sqrt(np.clip(1 - x * x, 0, 1))


def spine(shape: np.ndarray) -> np.ndarray:
    """A straight line through a shape, the long way."""
    middle = shape.mean(0)
    way = np.linalg.eigh(np.cov((shape - middle).T))[1][:, 1]
    return middle + np.outer([-120, 120], way)


def follow(line: np.ndarray, spot: np.ndarray) -> tuple:
    """How far along a line each spot is, how far beside it, and which way the line goes there."""
    length = measure(line)[-1]
    line = even(line, int(length * 10) + 2)
    near = cKDTree(line).query(spot, workers=4)[1]
    way, off = ahead(line)[near], spot - line[near]
    along = near * length / (len(line) - 1) + (off * way).sum(1)
    return along, off[:, 1] * way[:, 0] - off[:, 0] * way[:, 1], way


class Patch:
    """The cloth and what is sewn on it. Every pixel has a colour, a height, a gloss and the way its
    thread runs, and that is all the light needs to know."""

    def __init__(self, cloth: str, border: str, small: bool, width: int):
        self.border, self.small = border, small
        self.width, self.fine = width, 8 if small else 4  # it is drawn this many times too big
        # a small badge has fewer and thicker threads
        self.thread, self.rim = (4.2, 2.4) if small else (1.2, 1.4)
        self.scale = width * self.fine / 200  # pixels in a unit
        self.size = round(width * 1.15) * self.fine, width * self.fine
        self.zoom, self.about = 1, 0
        self.random = np.random.default_rng(1)
        self.weave(light(cloth))

    def weave(self, colour: np.ndarray) -> None:
        """The cloth is twill. A yarn runs over three and under one, a step further in every column,
        and that is what makes its slanting lines."""
        y, x = np.mgrid[0 : self.size[0], 0 : self.size[1]] / (self.scale * self.thread * 0.62)
        column = np.floor(x)
        step = (y / 0.9 + column) % 4
        over = step < 3
        along = np.where(over, step / 1.5 - 1, step * 2 - 7)
        bump = round_top(along) ** 0.7 * round_top(1.9 * (x - column - 0.5))
        tone = self.random.normal(1, 0.05, 1000)[column.astype(int) % 1000]
        self.high = (np.where(over, 0.19, 0.07) * self.thread * bump).astype(np.float32)
        self.colour = (colour * (tone * np.where(over, 1, 0.72))[..., None]).astype(np.float32)
        self.way = np.full((*self.size, 2), [0, 1], np.float32)
        self.gloss = np.full(self.size, 0.18, np.float32)
        self.solid = np.zeros(self.size, bool)

    def bigger(self, zoom: float, about: float) -> None:
        """From here on everything is drawn bigger, round this height on the middle line."""
        self.zoom, self.about = zoom, about

    def inside(self, shape: np.ndarray, room: float) -> tuple:
        """Which pixels are in a shape or up to room outside it, and how deep inside it they are."""
        corners = (shape + [100, 115]) * self.scale
        low = (corners.min(0) - (room + 1) * self.scale).clip(0).astype(int)
        high = (corners.max(0) + (room + 1) * self.scale).clip(0, self.size[::-1]).astype(int)
        mask = Image.new('1', tuple(high - low))
        ImageDraw.Draw(mask).polygon([tuple(c) for c in corners - low], fill=1)
        mask = np.array(mask)
        away = ndimage.distance_transform_edt(~(mask ^ ndimage.binary_erosion(mask)))
        deep = (np.where(mask, away + 1, -away) / self.scale).astype(np.float32)
        return (slice(low[1], high[1]), slice(low[0], high[0])), deep > -room, deep

    def threads(self, spot: np.ndarray, grain: np.ndarray, slant: float, fold: bool) -> tuple:
        """For every spot the number of its thread, how far across that thread it is (-1 to 1), how
        far along it, and which way the thread runs."""
        along, aside, way = follow(grain, spot)
        side = np.where(fold & (aside < 0), -1, 1)
        lean = np.radians(slant)
        across = along * np.sin(lean) - aside * side * np.cos(lean)
        # none of them lies perfectly straight
        across += 0.15 * np.sin(0.4 * spot[:, 0] + 2 * np.sin(0.3 * spot[:, 1]))
        reach = along * np.cos(lean) + aside * side * np.sin(lean)
        way = way * np.cos(lean) + way[:, ::-1] * [-1, 1] * (side * np.sin(lean))[:, None]
        thread = np.floor(across / self.thread).astype(int)
        across = 2 * (across / self.thread - thread) - 1
        # the two halves of a folded piece have threads of their own
        return (thread + 501 * (side > 0)) % 1000, across, reach, way

    def shorten(self, stitch: float, thread, reach, bump, tone) -> tuple:
        """Cuts the threads into stitches, each thread at other places. Every stitch is a little
        hump, lower at its ends, and has a tone of its own."""
        count = reach / stitch + thread * 0.382 + self.random.uniform(-0.16, 0.16, 1000)[thread]
        number = np.floor(count).astype(int)
        middle = 2 * (count - number) - 1
        end = (1 - np.abs(middle)) * stitch / self.thread
        bump = bump * (0.5 + 0.5 * np.sqrt(end.clip(0, 1))) + 0.12 * self.thread * (1 - middle**2)
        return bump, tone * self.random.normal(1, 0.05, 997)[(thread * 31 + number * 7) % 997]

    def sew(
        self,
        colour: str,
        shape: str | np.ndarray,
        grain: str | np.ndarray | None = None,  # the line that its threads cross
        slant: float = 90,  # at this angle
        fold: bool | None = None,  # they lean away on both sides, like the halves of a feather
        stitch: float = 0,  # cuts them into stitches of this length, for a wide piece
        lift: float = 1.6,  # how far it stands out
        grow: float = 0,  # makes it this much bigger all round
        rim: str | None = None,  # the colour of a thin line round it
        gloss: float = 1,
    ) -> None:
        """One piece of the drawing, thread by thread."""
        shape = outline(shape)
        alone = abs(shape[:, 0].min() + shape[:, 0].max()) < 0.2  # it lies across the middle line
        fold = alone if fold is None else fold
        if grain is None:
            grain = '0 -120, 0 120' if alone else spine(shape)
        grain, middle = bend(grain), np.array([0, self.about])
        shape, grain = ((line - middle) * self.zoom + middle for line in (shape, grain))

        # only the pixels in and round the shape matter: where they are, and how deep inside it
        box, near, deep = self.inside(shape, 1.2 + max(0, grow) + self.rim * bool(rim))
        inwards = np.stack(np.gradient(deep)[::-1], -1)[near] * self.scale
        spot = (np.argwhere(near)[:, ::-1] + [box[1].start + 0.5, box[0].start + 0.5]) / self.scale
        thread, across, reach, way = self.threads(spot - [100, 115], grain, slant, fold)

        # no two threads end at the same place, and every end is round
        ragged = self.random.normal(0, 0.19, 1000)[thread] - 0.28 * self.thread * across**2
        deep = deep[near] + grow + ragged * np.abs((inwards * way).sum(1)).clip(0, 1)
        tone = self.random.normal(1, 0.075, 1000)[thread]
        bump = 0.33 * self.thread * round_top(across)
        if stitch:
            bump, tone = self.shorten(stitch, thread, reach, bump, tone)

        # the rim, and the piece on top of it. Both are round at the edge, like a cushion
        for dye, more, rise in ((rim, self.rim, 0.5), (colour, 0, lift)):
            if dye:
                keep = deep + more > 0
                high = rise * round_top(1 - ((deep + more) / (1.6 * rise)).clip(0, 1)) + bump
                self.lay(box, near, keep, high, light(dye) * tone[:, None], way, gloss, alone)

    def feather(self, colour, line, width, slant=52, root=0.5, tip=0.42, cut=(0, 1), **more):
        """A piece round a line, which its threads cross as well."""
        self.sew(colour, blade(line, width, root, tip, cut), line, slant, **{'fold': True, **more})

    def lay(self, box, near, keep, high, colour, way, gloss, alone) -> None:
        """Puts threads on the picture, over what is there. A badge is the same left and right, so
        what is not in the middle is laid a second time in the mirror."""
        on = near.copy()
        on[near] = keep
        for turn in (1,) if alone else (1, -1):
            maps = (self.high, self.colour, self.way, self.gloss, self.solid)
            old_high, old_colour, old_way, old_gloss, solid = (m[:, ::turn][box] for m in maps)
            under = ndimage.uniform_filter(old_high, int(4 * self.scale))[on]
            old_high[on] = 0.75 * under + high[keep]
            old_colour[on], old_way[on] = colour[keep], way[keep] * [turn, 1]
            old_gloss[on], solid[on] = gloss, True

    def bind(self) -> None:
        """The border: thick yarn wrapped over the edge, one slanting loop beside the other."""
        wide, yarn = (15, 6) if self.small else (11.2, 2.5)
        # a line inside the shield, a little rounder than it, because yarn turns no sharp corner
        line = even(SHIELD, 2001)[:-1] * (1 - wide / 228)
        line = ndimage.gaussian_filter1d(line, 13, axis=0, mode='wrap')
        line = np.r_[line, line[:1]]
        box, near, _ = self.inside(line, 0)
        self.solid[:] = False  # the cloth is cut off along the border, with all that hangs over it
        self.solid[box] = near
        # a whole number of loops, so that the last one meets the first
        loops = measure(line)[-1] * np.sin(np.radians(68)) / yarn
        self.zoom, self.thread = 1, yarn * loops / round(loops)
        edge = blade(line, wide, 0, 0)
        self.sew(self.border, edge, line, 68, fold=False, lift=0.32 * wide, gloss=0.6)

    # --- light ---

    def shadow(self, high: np.ndarray) -> np.ndarray:
        """How much sun a spot gets. What stands higher on the side of the sun keeps it off."""
        flat = np.hypot(*SUN[:2])
        block = np.zeros_like(high)
        for far in np.arange(1, 15) * 0.3 * self.scale:
            move = [round(-far * s / flat) for s in (SUN[1], SUN[0])]
            block = np.maximum(block, np.roll(high, move, (0, 1)) - high - far * SUN[2] / flat)
        lit = 1 - 0.75 * (block / (0.55 * self.scale)).clip(0, 1)
        return ndimage.gaussian_filter(lit, 0.22 * self.scale)

    def sky(self, high: np.ndarray) -> np.ndarray:
        """How much light a spot gets from the sky: less in a hollow, a narrow one or a wide one."""
        sky = 1
        for units, most in ((1.3, 0.55), (4.5, 0.45)):
            hollow = ndimage.gaussian_filter(high[::2, ::2], units * self.scale / 2)
            hollow = hollow.repeat(2, 0).repeat(2, 1) - high
            sky = sky * (1 - (hollow / (units**0.75 * 1.3 * self.scale)).clip(0, most))
        return sky

    def glint(self, down: np.ndarray, right: np.ndarray) -> np.ndarray:
        """A thread shines where it lies square to the line halfway between the sun and the eye."""
        half = (SUN + [0, 0, 1]) / np.linalg.norm(SUN + [0, 0, 1])
        climb = (right * self.way[..., 0] + down * self.way[..., 1]).clip(-1.5, 1.5)
        square = 1 - (self.way @ half[:2] + climb * half[2]) ** 2 / (1 + climb**2)
        return self.gloss * (0.42 * square**6 + square**20)

    def shine(self) -> np.ndarray:
        """The colours with the light on them."""
        high = self.high * self.scale
        down, right = np.gradient(high)
        face = (SUN[2] - right * SUN[0] - down * SUN[1]) / np.sqrt(right**2 + down**2 + 1)
        face = face.clip(0) / SUN[2]
        lit, sky = self.shadow(high), self.sky(high)

        # sunlight is a little warm, and the light of the sky a little cold
        warm, cold = (0.62 * face * lit)[..., None], (0.33 * sky)[..., None]
        c = self.colour * (warm * [1.03, 1, 0.94] + cold * [0.95, 0.99, 1.08])
        # the gloss has the colour of the sun and, for the most part, of the thread
        gloss = self.glint(down, right) * lit * sky * face.clip(0, 1.3)
        most = self.colour.max(-1, keepdims=True)
        tint = 0.25 * light('#fff6e8') + 0.75 * self.colour / (most + 1e-4)
        c += gloss[..., None] * tint * (0.10 + 0.55 * most)
        # what is too bright for a screen comes close to white, and does not become a hard spot
        return np.where(c > 0.65, 1 - 0.35 * np.exp((0.65 - c) / 0.35), c)

    def picture(self) -> Image.Image:
        """The finished badge at its real size: each pixel is the mean of the small ones in it."""
        colour = np.concatenate([self.shine(), np.ones((*self.size, 1))], -1)
        colour *= self.solid[..., None]
        colour = colour.reshape(-1, self.fine, self.width, self.fine, 4).mean((1, 3))
        solid = colour[..., 3:]
        colour = screen(colour[..., :3] / np.maximum(solid, 1e-4))
        return Image.fromarray((np.concatenate([colour, solid], -1) * 255 + 0.5).astype('uint8'))


def badge(name: str, small: bool = False, width: int = 440) -> Image.Image:
    """One finished badge, as wide as you like. The small drawing is bolder, for a badge that is
    shown no bigger than a word."""
    draw, cloth, border = BADGES[name]
    patch = Patch(cloth, border, small, width)
    draw(patch, small)
    patch.bind()
    return patch.picture()


def save(picture: Image.Image, name: str, quality: int) -> None:
    path = OUT / f'badge-{name}.webp'
    picture.save(path, method=6, quality=quality)
    print(f'{path.name:22} {picture.width}x{picture.height} {path.stat().st_size / 1024:.1f} KB')


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in BADGES:
        big = badge(name)
        save(big, name, 78)
        save(big.resize((220, 253), Image.LANCZOS), f'{name}-medium', 82)
        save(badge(name, small=True, width=96), f'{name}-small', 90)
