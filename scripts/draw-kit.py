# Draws what the four teams wear: the cloth at the top of a page, and the back of a shirt.
#
#   uv run --with numpy --with scipy --with numba --with pillow python scripts/draw-kit.py
#
# 1. A sheet of cloth is simulated: a net of points that keep their distance. It is pushed together
#    a little, so it has to fold.
# 2. A lamp at the upper left turns the folds into light and shade.
# 3. Each team's print is a few plain shapes, put where the folded cloth has them.
#
# The prints and the light are saved as separate pictures. The website puts the light on top of the
# words as well, so the score looks printed on the shirt and not on the screen.

import os
from pathlib import Path

import numba as nb
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.interpolate import splev, splprep

OUT = Path(__file__).parent.parent / 'apps/web/kit'

# ---- the cloth ----


@nb.njit(fastmath=True, inline='always')
def keep_apart(p, held, on, a, b, c, d, rest, stiff):
    """Two points of the net pull or push each other until they are `rest` apart again."""
    if not (on[a, b] and on[c, d]):
        return
    dx, dy, dz = p[c, d, 0] - p[a, b, 0], p[c, d, 1] - p[a, b, 1], p[c, d, 2] - p[a, b, 2]
    length = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9
    s = stiff * (length - rest) / length * 0.5
    if not held[a, b]:
        p[a, b, 0] += dx * s
        p[a, b, 1] += dy * s
        p[a, b, 2] += dz * s
    if not held[c, d]:
        p[c, d, 0] -= dx * s
        p[c, d, 1] -= dy * s
        p[c, d, 2] -= dz * s


@nb.njit(fastmath=True)
def settle(p, held, on, steps, bend, lift):
    """Lets the net move until it comes to rest. This is called position based dynamics."""
    height, width = on.shape
    before = p.copy()
    for _ in range(steps):
        for i in range(height):
            for j in range(width):
                if held[i, j] or not on[i, j]:
                    continue
                for k in range(3):
                    speed = (p[i, j, k] - before[i, j, k]) * 0.985
                    before[i, j, k] = p[i, j, k]
                    p[i, j, k] += speed
                p[i, j, 2] += lift
        for _ in range(3):
            for i in range(height):
                for j in range(width):
                    right, down = j + 1 < width, i + 1 < height
                    if right:
                        keep_apart(p, held, on, i, j, i, j + 1, 1.0, 1.0)
                    if down:
                        keep_apart(p, held, on, i, j, i + 1, j, 1.0, 1.0)
                    if right and down:  # cloth gives way more easily on the slant
                        keep_apart(p, held, on, i, j, i + 1, j + 1, 1.41421, 0.35)
                        keep_apart(p, held, on, i, j + 1, i + 1, j, 1.41421, 0.35)
                    # every other point too, or it would fold as sharply as paper
                    if j + 2 < width:
                        keep_apart(p, held, on, i, j, i, j + 2, 2.0, bend)
                    if i + 2 < height:
                        keep_apart(p, held, on, i, j, i + 2, j, 2.0, bend)


def drape(size, seed, lump, levels, place):
    """
    Folds a sheet of cloth, first on a coarse net for the big folds and then on finer ones.
    place(x, y) gives where each point starts, which ones are held there, and which are cloth.
    """
    random = np.random.default_rng(seed)
    p = None
    for cell, steps, bend, lift in levels:
        width, height = (round(s / cell) + 1 for s in size)
        y, x = np.mgrid[0:height, 0:width] * float(cell)
        to_x, to_y, held, on = place(x, y)
        start = np.stack([to_x, to_y, 0 * x], -1) / cell
        if p is None:
            p = start.copy()
            noise = [random.standard_normal((height, width)) for _ in range(3)]
            fine, middle, coarse = (
                ndimage.gaussian_filter(n, s) * s for n, s in zip(noise, (2, 4, 8))
            )
            p[..., 2] = lump * (0.6 * fine + middle + coarse)
        else:
            old_height, old_width = p.shape[:2]
            grid = np.mgrid[0 : old_height - 1 : height * 1j, 0 : old_width - 1 : width * 1j]
            finer = [ndimage.map_coordinates(p[..., k], grid, order=1) for k in range(3)]
            p = np.stack(finer, -1) * (width - 1) / (old_width - 1)
        p[held | ~on] = start[held | ~on]
        settle(p, held, on, steps, bend, lift)
    return p * levels[-1][0]


# ---- the light ----

LAMP = np.array([-0.55, -0.62, 0.62]) / np.linalg.norm([-0.55, -0.62, 0.62])


def shade(z):
    """How bright each spot of a surface is, where 1 is flat cloth, and how much it shines."""
    slope_y, slope_x = np.gradient(z)
    normal = np.stack([-slope_x, -slope_y, np.ones_like(z)], -1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    # a fold in front of the lamp keeps the light off what is behind it
    across = LAMP[:2] / np.hypot(*LAMP[:2])
    drop = LAMP[2] / np.hypot(*LAMP[:2])
    hidden = np.zeros_like(z)
    for step in np.geomspace(2, 90, 16):
        fold = ndimage.shift(z, (-across[1] * step, -across[0] * step), order=1, mode='nearest')
        hidden = np.maximum(hidden, np.clip((fold - z - step * drop) / (2 + 0.05 * step), 0, 1))
    direct = np.clip(normal @ LAMP, 0, None) * (1 - 0.75 * ndimage.gaussian_filter(hidden, 1.5))
    # and a valley sees less of the sky
    sky = 0.5 + 0.5 * normal[..., 2]
    for reach, much in ((6, 1.0), (18, 1.2), (50, 1.4)):
        depth = (ndimage.gaussian_filter(z, reach) - z) / reach
        sky *= np.clip(1 - np.clip(depth, 0, None) * much, 0.35, 1)
    half = LAMP + [0, 0, 1]
    half /= np.linalg.norm(half)
    shine = np.clip(normal @ half, 0, 1) ** 24 - half[2] ** 24
    return (0.62 * direct + 0.38 * sky) / (0.62 * LAMP[2] + 0.38), np.clip(shine, 0, 1)


# ---- colours and shapes ----


def to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_screen(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def colour(code):
    return to_linear(np.array([int(code[i : i + 2], 16) for i in (1, 3, 5)]) / 255)


def cloth(x, code):
    return np.broadcast_to(colour(code), (*x.shape, 3)).copy()


def lay(under, code, amount):
    return under * (1 - amount[..., None]) + colour(code) * amount[..., None]


def inside(distance, soft=0.35):
    """1 inside a shape and 0 outside of it, with a soft edge. The distance is negative inside."""
    return np.clip(0.5 - distance / soft, 0, 1)


def smooth(start, end, x):
    t = np.clip((x - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def blade(x, y, centre, radius, start, end, wide, tip, butt):
    """A stroke along a part of a circle that gets thin at both ends."""
    angle = np.degrees(np.arctan2(centre[1] - y, x - centre[0])) % 360
    t = (angle - start) / (end - start)
    along = np.clip(t, 1e-4, 1 - 1e-4)
    middle = butt / (butt + tip)
    thick = wide * (along / middle) ** butt * ((1 - along) / (1 - middle)) ** tip
    distance = np.abs(np.hypot(x - centre[0], y - centre[1]) - radius) - thick
    return np.where((t > 0) & (t < 1), distance, 9)


# ---- the prints ----
# (0, 0) is where the middle of the ground gets sewn on, and the ground reaches out to 73.
# `quiet` is how much of the small pattern there is. `words` is where the page has its white words:
# on the 'left' of the ground, or 'above' it. Two of the prints have to make room for them.


def hawks(x, y, quiet=1, words=None):
    """A wing: long feathers that sweep up around the ground."""
    c = cloth(x, '#1d3fb5')
    row = np.floor(y / 11)
    across, down = (x / 22 + (row % 2) / 2) % 1 - 0.5, (y / 11) % 1
    c = lay(c, '#1b3bab', inside(np.hypot(across * 22, down * 11) - 11, 1.2) * quiet)
    feathers = (
        (262, 171, 92, 12, '#1a37a2'),
        (239, 172, 93, 13, '#122a80'),
        (214, 173, 95, 12, '#4f78f0'),
        (190.5, 174, 96.5, 11.5, '#122a80'),
        (169, 175, 98.5, 10.4, '#ffffff'),
        (149, 176, 101, 9.6, '#ff7b1c'),
        (130.5, 177, 104, 8.8, '#122a80'),
        (113.5, 178, 108, 8, '#4f78f0'),
        (98, 179, 113, 7, '#ffffff'),
        (84, 180, 119, 6.2, '#122a80'),
    )
    for radius, start, end, wide, code in feathers:
        feather = blade(x, y, (118, 150), radius, start, end, wide, 0.75, 0.5)
        c = lay(c, code, inside(feather))
    return c


def spots(x, y, size=15):
    """A panther's coat: broken rings around a paler middle."""
    random = np.random.default_rng(4)
    n = 64
    jitter = random.normal(0, 0.1, (n, n, 2))
    scale, turn = random.uniform(0.78, 1.12, (n, n)), random.uniform(0, 6.28, (n, n))
    ring, middle = np.zeros_like(x), np.zeros_like(x)
    # a spot can reach into the cells next to its own
    for down in (-1, 0, 1):
        for across in (-1, 0, 1):
            j = np.floor(y / size) + down
            i = np.floor(x / size - (j % 2) / 2) + across
            cell = (j % n).astype(int), (i % n).astype(int)
            dx = x - (i + 0.5 + (j % 2) / 2 + jitter[*cell, 0]) * size
            dy = y - (j + 0.5 + jitter[*cell, 1]) * size
            angle = np.arctan2(dy, dx) + turn[cell]
            far = np.hypot(dx, dy) / scale[cell] / size
            gaps = np.sin(2 * angle) * 1.5 + np.sin(3 * angle + turn[cell]) + 1.5
            wide = 0.095 * np.clip(gaps / 1.6, 0, 1)
            edge = np.abs(far - 0.33 - 0.035 * np.sin(2 * angle)) - wide
            ring = np.maximum(ring, inside(edge * size, 0.5))
            middle = np.maximum(middle, inside((far - 0.25) * size, 1.5))
    return ring, middle


def panthers(x, y, quiet=1, words=None):
    """Five scratches of a claw across a black coat."""
    ring, middle = spots(x, y)
    c = lay(cloth(x, '#1c1d22'), '#26272d', middle * 0.8 * quiet)
    c = lay(c, '#0e0f12', ring * quiet)
    # the edge of a scratch is torn
    random = np.random.default_rng(4)
    torn = ndimage.gaussian_filter1d(random.standard_normal((14, 900)), 2.2, axis=1, mode='wrap')
    torn /= torn.std()
    centre = (215, 205)
    angle = np.degrees(np.arctan2(centre[1] - y, x - centre[0]))
    far = np.hypot(x - centre[0], y - centre[1])
    scratches = (
        (405, 160, 116, 7, '#2e2f36'),
        (377, 161, 113, 10.5, '#f5b921'),
        (347, 162, 110, 12, '#f5b921'),
        (316, 163, 107, 12.5, '#f5b921'),
        (285, 164, 104, 11.5, '#f5b921'),
        (256, 165, 108, 8, '#f5b921'),
        (232, 167, 112, 5.5, '#2e2f36'),
    )
    shorter = {
        'left': {377: (148, 113), 347: (152, 110)},
        'above': {377: (161, 131), 347: (162, 121)},
    }
    for i, (radius, start, end, wide, code) in enumerate(scratches):
        start, end = shorter.get(words, {}).get(radius, (start, end))
        which = [2.0 * i + (far > radius), (angle - 90) * 11 % 899]
        rough = ndimage.map_coordinates(torn, which, order=1, mode='wrap')
        edge = blade(x, y, centre, radius, start, end, wide, 1.1, 0.9) + rough * 0.5
        c = lay(c, code, inside(edge))
    return c


def drifters(x, y, quiet=1, words=None):
    """A river delta: thin streams that find each other on their way to the sea."""
    c = cloth(x, '#0a6e64')
    ripple = y + 14 * np.sin(x / 38 + 0.6) + 5 * np.sin(x / 17 + y / 22 + 1.2) + 0.3 * x
    c = lay(c, '#09675d', inside((np.abs(ripple / 8.5 % 1 - 0.5) - 0.28) * 8.5, 0.5) * quiet)
    # every stream begins as a point
    begin = -112 if words == 'left' else -172
    grown = (0.05 + 0.95 * smooth(-170, 60, x)) * smooth(begin, begin + 46, x)
    streams = (
        (-62, 7.5, 5, '#06564f'),
        (-44, 6.5, 74, '#35b5a5'),
        (-27, 5.8, -30, '#ffe9b8'),
        (-10, 8.6, 33, '#ff8a66'),
        (9, 6, -13, '#06564f'),
        (25, 5.8, 51, '#ffe9b8'),
        (42, 7, 5, '#35b5a5'),
        (62, 8, 5, '#06564f'),
    )
    for at, wide, meet, code in streams:
        way = y + 0.66 * x - at + 11 * np.sin(x / 34 + at / 20) + 5 * np.sin(x / 15 + at * 0.13)
        # two arms, until x reaches `meet`
        arm = np.abs(np.abs(way) - 5.5 * smooth(meet, meet - 110, x))
        c = lay(c, code, inside(arm - wide * grown) * (x > begin))
    return c


def strikers(x, y, quiet=1, words=None):
    """A ridge of peaks that climbs from one corner to the other."""
    c = cloth(x, '#8c1d40')
    zigzag = (y + np.abs((x / 24) % 1 - 0.5) * 20) / 9
    c = lay(c, '#84193b', inside((np.abs(zigzag % 1 - 0.5) - 0.25) * 9, 0.5) * quiet)
    peaks_x = (-190, -142, -122, -84, -62, -26, -4, 34, 54, 90, 110, 150, 170, 230)
    peaks_y = (164, 104, 120, 62, 86, 28, 54, -12, 12, -52, -24, -86, -60, -136)
    below = y - np.interp(x, peaks_x, peaks_y)
    grown = 0.3 + 0.7 * smooth(-180, 60, x)
    stripes = (
        (11, '#7a1737'),
        (15, '#5d102a'),
        (11, '#c8486f'),
        (4, '#5d102a'),
        (9, '#ffb48a'),
        (4, '#5d102a'),
        (7, '#ffffff'),
        (4, '#5d102a'),
        (12, '#c8486f'),
        (16, '#5d102a'),
    )
    top = -30
    for wide, code in stripes:
        edge = np.maximum(top * grown - below, below - (top + wide) * grown)
        c = lay(c, code, inside(edge * 0.8) * (x > -188))
        top += wide
    return c


PRINTS = {'haw': hawks, 'pan': panthers, 'del': drifters, 'sum': strikers}

# ---- the cloth at the top of a page ----

SPARE = 24  # the cloth goes on outside the picture, because it is held at its edge

# The whole sheet, and where the ground gets sewn on. globals.css knows these numbers too.
SIZE = (440, 300)
GROUND = (290, 180)
PHONE = 95


def fold_sheet():
    whole = tuple(s + 2 * SPARE for s in SIZE)
    middle = tuple(g + SPARE for g in GROUND)
    slant = np.radians(28)

    def place(x, y):
        """Pushes the cloth together along a slant, by 3.5%. The ground pulls it in as well."""
        dx, dy = x - middle[0], y - middle[1]
        push = 0.035 * (dx * np.cos(slant) + dy * np.sin(slant))
        sewn = np.hypot(dx, dy) < 73
        to_x = np.where(sewn, middle[0] + dx * 0.985, x - push * np.cos(slant))
        to_y = np.where(sewn, middle[1] + dy * 0.985, y - push * np.sin(slant))
        edge = (x < 0.01) | (y < 0.01) | (x > whole[0] - 0.01) | (y > whole[1] - 0.01)
        return to_x, to_y, sewn | edge, np.ones_like(sewn)

    levels = ((8, 900, 0.9, 0), (4, 500, 0.7, 0), (2, 300, 0.4, 0), (1, 140, 0.2, 0))
    return drape(whole, 3, 0.6, levels, place)


def look_down(p, scale):
    """For every pixel: which spot of the cloth is there, and how high it is."""
    x, y = np.meshgrid(*((np.arange(s * scale) + 0.5) / scale + SPARE for s in SIZE))
    at = lambda k, u, v: ndimage.map_coordinates(p[..., k], [v, u], order=1, mode='nearest')
    u, v = x.copy(), y.copy()
    for _ in range(12):  # go where the cloth is too far left, a few times, until it fits
        u, v = u + (x - at(0, u, v)) * 0.9, v + (y - at(1, u, v)) * 0.9
    height = ndimage.map_coordinates(p[..., 2], [v, u], order=3, mode='nearest')
    return u - SPARE, v - SPARE, height * scale


def draw_cloth():
    p = fold_sheet()
    # In a wide window the page goes on where the picture ends, in the plain colour. So the folds and
    # the small pattern fade out before that.
    fade = lambda u, v: smooth(0, 60, u) * smooth(0, 40, v)
    # The light is soft, so a smaller picture will do. 50% grey changes nothing (it is laid over
    # the page with hard-light), darker is shade and lighter is light.
    u, v, z = look_down(p, 3)
    bright, shine = shade(ndimage.gaussian_filter(z, 2.2) * 0.62)
    bright = bright ** (1 / 2.4)
    light = np.clip((bright - 1) * 0.75 + shine * 0.12, 0, 1)
    grey = np.where(bright < 1, bright - 1, light) / 2 * fade(u, v)
    save(Image.fromarray(np.round((grey + 0.5) * 255).astype('uint8')), 'light', 82)
    u, v, _ = look_down(p, 5)
    x, y, quiet = u - GROUND[0], v - GROUND[1], fade(u, v)
    # A phone only shows the part around the ground. It has the words above the ground and not next
    # to it, so the print is smaller there, and lower.
    phone = np.s_[:, (GROUND[0] - PHONE) * 5 : (GROUND[0] + PHONE) * 5]
    for team, paint in PRINTS.items():
        save(picture(to_screen(paint(x, y, quiet, 'left'))), f'cloth-{team}', 80)
        c = paint((x[phone] - 14) / 0.69, (y[phone] - 40) / 0.69, quiet[phone], 'above')
        save(picture(to_screen(c)), f'cloth-{team}-phone', 78)


# ---- the back of a shirt ----


def curve(*points):
    line, _ = splprep(np.array(points, float).T, s=0, k=min(3, len(points) - 1))
    return np.stack(splev(np.linspace(0, 1, 400), line), -1)


# The right half of a shirt that is 100 high, from the middle of the neck round to the hem.
NECK = curve((0, 9.2), (5.5, 8.4), (10.5, 5.2))
SHOULDER = curve((10.5, 5.2), (18, 7.6), (26, 11.2), (32, 15.4))
ARM = curve((32, 15.4), (38, 22), (43.5, 31), (47.5, 40.5))
CUFF = curve((47.5, 40.5), (41, 44.6), (34.6, 46.6))
UNDER_ARM = curve((34.6, 46.6), (32, 41), (29.6, 35.5))
SIDE = curve((29.6, 35.5), (28.3, 48), (27.6, 64), (28.2, 80), (29.4, 94.5))
HEM = curve((29.4, 94.5), (18, 96.6), (0, 97.4))
# where the sleeve and the panel at the side are sewn on
SLEEVE_SEAM = curve((27.5, 11.9), (25.2, 18), (25.6, 27), (29.6, 35.5))
PANEL_SEAM = curve((29.6, 35.5), (24.5, 52), (23.4, 72), (24.6, 95.6))

HALF = np.concatenate([NECK, SHOULDER, ARM, CUFF, UNDER_ARM, SIDE, HEM])
OUTLINE = np.concatenate([HALF, (HALF * [-1, 1])[::-1]]) + [50, 0]


def fill(points, pixels, room, scale=4):
    """A shape as a picture that is 1 inside. `room` is the margin around the shirt."""
    k = pixels * scale / (100 + 2 * room)
    im = Image.new('L', (pixels * scale, pixels * scale))
    ImageDraw.Draw(im).polygon([tuple(point) for point in (points + room) * k], fill=255)
    return np.asarray(im.resize((pixels, pixels), Image.BOX), float) / 255


def fold_shirt():
    def place(x, y):
        """Cloth in the shape of a shirt. It is held all round, a bit closer than it is wide."""
        on = fill(OUTLINE, len(x), 0) > 0.5
        sleeve = np.clip(np.abs(x - 50) - 29, 0, None)
        low = smooth(25, 95, y)
        to_x = 50 + (x - 50) * (0.9775 - 0.0275 * low) - np.sign(x - 50) * sleeve * 0.06 + low
        to_y = 50 + (y - 50) * 0.98 + sleeve * 0.05
        return to_x, to_y, on & ~ndimage.binary_erosion(on), on

    # a little lift, as if somebody was in it
    levels = ((2.5, 800, 0.9, 8e-4), (1.25, 500, 0.8, 4e-4), (0.5, 300, 0.45, 1.6e-4))
    return drape((100, 100), 3, 0.9, levels, place)[..., 2]


# sleeves, collar, cuffs, thin lines, and which part of the big print is on the back
SHIRTS = {
    'haw': ('#122a80', '#ff7b1c', '#ff7b1c', '#ffffff', (-196, -34, 1.55)),
    'pan': ('#0e0f12', '#f5b921', '#f5b921', '#0e0f12', (-238, -34, 1.75)),
    'del': ('#06564f', '#ffe9b8', '#ff8a66', '#ffe9b8', (-196, -46, 1.62)),
    'sum': ('#5d102a', '#ffb48a', '#ffb48a', '#ffffff', (-214, -50, 1.62)),
}


def draw_shirts(teams, pixels=1200, ending='', room=6):
    k = pixels / (100 + 2 * room)
    y, x = np.mgrid[0:pixels, 0:pixels] / k - room
    from_middle = np.abs(x - 50)

    def far(line):
        """How far every pixel is from a line and from the same line on the other side."""
        im = Image.new('L', (pixels, pixels))
        for side in (1, -1):
            points = (line * [side, 1] + [50 + room, room]) * k
            ImageDraw.Draw(im).line([tuple(point) for point in points], fill=255, width=2)
        return ndimage.distance_transform_edt(np.asarray(im) == 0) / k

    shape = fill(OUTLINE, pixels, room, 2)
    neck, cuff, hem = far(NECK), far(CUFF), far(HEM)
    sleeve_seam, panel_seam = far(SLEEVE_SEAM), far(PANEL_SEAM)
    height = fold_shirt()
    z = ndimage.map_coordinates(height, [y / 0.5, x / 0.5], order=3, mode='constant') * k
    # a seam pulls the cloth in
    for distance, deep, wide in (
        (sleeve_seam, 1.6, 0.5),
        (panel_seam, 1.2, 0.45),
        (neck - 3.4, 1.3, 0.4),
        (cuff - 4.2, 1.1, 0.4),
        (hem - 2.6, 0.9, 0.35),
    ):
        z -= deep * np.exp(-((distance / wide) ** 2))
    bright, shine = shade(ndimage.gaussian_filter(z, 2.4) * 0.85)

    sleeve_at = np.interp(y, SLEEVE_SEAM[:, 1], SLEEVE_SEAM[:, 0], left=27.5, right=99)
    panel_at = np.interp(y, PANEL_SEAM[:, 1], PANEL_SEAM[:, 0], left=99)
    sleeve = (from_middle > sleeve_at) & (y < 47)
    panel = (from_middle > panel_at) & (y > 35.4)
    is_cuff, is_neck = (from_middle > 25) & (y > 30), y < 20
    for team in teams:
        dark, collar, cuffs, thin, (left, top, scale) = SHIRTS[team]
        c = PRINTS[team](left + x * scale, top + y * scale)
        c = lay(c, dark, (sleeve | panel) * 1.0)
        along_panel = ~panel & (y > 36) & (from_middle < 30)
        c = lay(c, thin, inside(np.abs(panel_seam - 0.55) - 0.35, 0.15) * along_panel)
        c = lay(c, thin, inside(np.abs(cuff - 5.2) - 0.35, 0.15) * is_cuff)
        c = lay(c, cuffs, inside(cuff - 4.2, 0.15) * is_cuff)
        c = lay(c, collar, inside(neck - 3.4, 0.15) * is_neck)
        # the collar is ribbed
        rib = 0.9 + 0.1 * np.sin(np.arctan2(y + 4, x - 50) * 160)
        c *= np.where((neck < 3.4) & is_neck, rib, 1)[..., None]
        c = to_screen(c * bright[..., None] + 0.05 * shine[..., None])
        # it lies on the page, so it has a shadow
        shadow = ndimage.gaussian_filter(ndimage.shift(shape, (1.3 * k, k)), 1.1 * k) * 0.32
        cover = shape + (1 - shape) * shadow
        c *= (shape / np.maximum(cover, 1e-3))[..., None]
        whole = np.dstack([c, cover]).reshape(pixels // 3, 3, pixels // 3, 3, 4).mean((1, 3))
        save(picture(whole), f'shirt-{team}{ending}', 80)


# ---- the knit ----


def draw_knit(size=96, loop=6, row=4, fine=6, strength=0.09):
    """A small tile of knitted cloth, rows of loops with a hole between them. Grey, like the light."""
    y, x = np.mgrid[0 : size * fine, 0 : size * fine] / fine
    line = np.floor(y / row)
    across, down = ((x + (line % 2) * loop / 2) % loop) - loop / 2, (y % row) - row / 2
    hole = np.clip(1 - np.hypot(across, down) / 1.05, 0, 1) ** 0.7
    knit = 0.35 * np.cos(across / loop * 2 * np.pi) - 1.5 * hole
    knit = knit.reshape(size, fine, size, fine).mean((1, 3))
    random = np.random.default_rng(1).standard_normal((size, size))
    knit += 0.5 * ndimage.gaussian_filter(random, 0.7, mode='wrap')
    knit -= knit.mean()
    knit = 0.5 + strength * knit / np.abs(knit).max()
    save(Image.fromarray(np.round(knit * 255).astype('uint8')), 'knit', 70)


# ---- saving ----


def picture(c):
    return Image.fromarray(np.round(np.clip(c, 0, 1) * 255).astype('uint8'))


def save(im, name, quality):
    path = OUT / f'{name}.webp'
    im.save(path, quality=quality, alpha_quality=80, method=6)
    print(f'{path.name:18} {im.width} x {im.height}, {os.path.getsize(path) / 1024:.0f} KB')


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    draw_knit()
    draw_shirts(SHIRTS)
    # the one that a fan gets to see up close
    draw_shirts(['haw'], pixels=2700, ending='-large')
    draw_cloth()
