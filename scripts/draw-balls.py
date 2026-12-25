# Draws the leather: a small cricket ball in four colours, a large red one, and a close-up of it.
# Run it with: uv run scripts/draw-balls.py
#
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "numba", "pillow"]
# ///
"""Every picture is made in the same three steps: shape the leather, sew it, switch the lamp on.

The leather is a height for every pixel: grain, a raised seam, small dents where the thread pulls.
The thread is a row of little balls laid close together, and the highest ball wins each pixel.
The seeds are fixed: the same balls every time.
"""

import os
from pathlib import Path
from typing import NamedTuple

import numpy as np
from numba import njit, prange, set_num_threads
from PIL import Image
from scipy import ndimage
from scipy.spatial import KDTree

OUT = Path(__file__).parent.parent / 'apps/web/kit'
CORES = max(1, (os.cpu_count() or 2) // 2 - 1)  # leave the other half of the machine

WIDE, TALL, CLOSE_FINE = 960, 680, 3  # the close-up's size, and how many times bigger it is drawn

# The leather and the thread of each ball. The page prints a dark number on white and yellow, and a
# white one on green and red.
BALLS = {
    'ball-white': ('#f6f2e6', '#1b4431'),
    'ball-green': ('#1f5a34', '#f6f0de'),
    'ball-yellow': ('#ffce28', '#2a2521'),
    'ball-red': ('#b41a24', '#f6f0de'),
}
# From near the lamp is stronger, so the thread itself is a little darker.
BIG_RED = ('#b41a24', '#e9dfc5')
CLOSE_UP = ('#ab1720', '#efe6d0')
CALM = 0.62  # the middle of a small ball, up to here, is kept calm for the number


class Look(NamedTuple):
    """What is different between the small balls and the large one."""

    size: int  # of the picture
    fine: int  # how many times bigger it is drawn
    middle: float  # where the middle of the ball is, 0.5 is the middle of the picture
    turn: float  # how far the seam is turned away from the middle of the ball, in degrees
    lean: float  # how far the seam leans to the right, in degrees
    near: bool  # near enough to see pores, scuffs and the twist of the thread
    around: float  # how far the lamp reaches around the ball
    deep: float  # how dark it gets where the lamp or the room is hidden
    lamp: float  # how bright the lamp is
    room: float  # and the light from everywhere else
    shadow: tuple  # on the shirt: how far aside, where it begins and ends to fade, how dark


# The light on the small ones is flat, so the number is easy to read. The large one has no number,
# so its seam runs across the middle, and it gets a stronger lamp and a longer, softer shadow.
SMALL = Look(168, 6, 0.5, 53.5, -17, False, 0.75, 0.45, 0.6, 0.63, (0.05, 0.9, 1.055, 0.6))
LARGE = Look(820, 3, 0.46, 162, 38, True, 0.32, 0.15, 1.0, 0.38, (0.076, 0.7, 1.085, 1.0))


def unit(v: tuple) -> np.ndarray:
    return np.array(v, float) / np.linalg.norm(v)


LAMP = unit((-0.55, -0.62, 0.62))  # from the upper left. x is right, y is down, z is towards you
FLAT = np.hypot(LAMP[0], LAMP[1])
HALFWAY = unit(LAMP + (0, 0, 1))  # half way between the lamp and the eye, where shiny things glint
SUN, SKY = np.array([1.03, 1.0, 0.94]), np.array([0.95, 1.0, 1.07])  # a warm lamp in a cool room
WAX = np.array([1.0, 0.965, 0.9])  # the colour of the shine
BRIGHT = np.array([0.2126, 0.7152, 0.0722])  # how much each colour adds to how bright it looks


def light(colour: str) -> np.ndarray:
    """A hex colour as amounts of light, which is what adds and multiplies the way lamps do."""
    c = np.array([int(colour[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def screen(c: np.ndarray) -> np.ndarray:
    """The way back: amounts of light to what a screen wants."""
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def step(a: float, b: float, x: np.ndarray) -> np.ndarray:
    """0 up to a, 1 from b on, and a smooth slope between them."""
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bell(x: np.ndarray, wide: float) -> np.ndarray:
    """1 at zero, and falling away smoothly on both sides."""
    return np.exp(-((x / wide) ** 2))


def squeeze(v: np.ndarray, knee: float, top: float) -> np.ndarray:
    """Like film: above the knee, light is squeezed and not cut off, so nothing passes the top."""
    room = top - knee
    return np.where(v < knee, v, top - room * np.exp(-np.maximum(v - knee, 0) / room))


def noise(rng, shape: tuple, size: float) -> np.ndarray:
    """Soft random hills, about `size` pixels wide."""
    soft = ndimage.gaussian_filter(rng.standard_normal(shape), size, mode='nearest')
    return soft / soft.std()


def hills(rng, shape: tuple, size: float) -> np.ndarray:
    """The same, but quicker. Wide hills need few pixels, so they are made small and stretched."""
    small = noise(rng, (shape[0] // 9, shape[1] // 9), size / 9)
    return ndimage.zoom(small, np.array(shape) / small.shape, order=1)


# --- leather -------------------------------------------------------------------------------------


class Surface(NamedTuple):
    """What we know about every pixel before the lamp is on."""

    height: np.ndarray  # in pixels
    normal: np.ndarray  # the way it faces, as x, y and z
    thread: np.ndarray  # 1 where thread is on top, 0 where it is leather
    tone: np.ndarray  # how light this bit of thread is


def new_surface(height: np.ndarray, normal: np.ndarray) -> Surface:
    shape = height.shape
    bare = np.zeros(shape, np.uint8)
    return Surface(height.astype('f4'), normal.astype('f4'), bare, np.ones(shape, 'f4'))


def grain(spots: np.ndarray, seeds: np.ndarray, crease: float) -> np.ndarray:
    """Leather is little pillows with creases between them: 1 on a pillow, 0 in a crease.

    Every seed is the middle of a pillow. A crease is where two seeds are equally near.
    """
    near = KDTree(seeds).query(spots, k=2, workers=CORES)[0]
    return step(0, crease, near[..., 1] - near[..., 0])


def facing(high: np.ndarray, base: np.ndarray, fine: float) -> np.ndarray:
    """The way a surface faces when a smooth shape, which faces `base`, gets bumps of height `high`.

    The bumps tip it over by their slope, but only along the shape and never into it.
    """
    down, right = np.gradient(ndimage.gaussian_filter(high, 0.8), 1 / fine)
    into = right * base[..., 0] + down * base[..., 1]
    slope = np.stack([right, down, np.zeros_like(right)], -1) - base * into[..., None]
    normal = base - slope
    return normal / np.linalg.norm(normal, axis=-1, keepdims=True)


# --- thread --------------------------------------------------------------------------------------


def fibres(size: int = 256) -> np.ndarray:
    """A small picture of fibres lying side by side. It is wrapped around every thread."""
    rng = np.random.default_rng(1)

    def streaks(wide: float, long: float) -> np.ndarray:
        soft = ndimage.gaussian_filter(rng.standard_normal((size, size)), (wide, long), mode='wrap')
        return soft / soft.std()

    return (0.75 * streaks(0.8, 14) + 0.45 * streaks(3, 24)).astype(np.float32)


FIBRES = fibres()


@njit(fastmath=True)
def unit3(x, y, z):
    n = np.sqrt(x * x + y * y + z * z) + 1e-9
    return x / n, y / n, z / n


@njit(fastmath=True)
def draw_ball(surface, spot, size, way, place, seed, shade, rough):
    """One ball of a thread that runs `way`, drawn where it is higher than what is there already."""
    x, y, z = spot
    rows, columns = surface.height.shape
    flat = np.sqrt(way[0] ** 2 + way[1] ** 2) + 1e-6
    for i in range(max(0, int(np.ceil(y - size))), min(rows, int(np.floor(y + size)) + 1)):
        for j in range(max(0, int(np.ceil(x - size))), min(columns, int(np.floor(x + size)) + 1)):
            nx, ny = (j - x) / size, (i - y) / size
            left = 1 - nx * nx - ny * ny
            if left <= 0 or z + np.sqrt(left) * size <= surface.height[i, j]:
                continue
            nz = np.sqrt(left)
            surface.height[i, j] = z + nz * size
            # look up the fibre here, and tip the surface a little towards the next one
            side = max(-1.0, min(1.0, (nx * way[1] - ny * way[0]) / flat))
            a, b = int(np.arcsin(side) * 26 + seed * 90) & 255, int(place * 60) & 255
            tip = (FIBRES[(a + 1) & 255, b] - FIBRES[(a - 1) & 255, b]) * rough / flat
            surface.normal[i, j] = unit3(nx + tip * way[1], ny - tip * way[0], nz)
            surface.thread[i, j] = 1
            surface.tone[i, j] = shade * (1 + rough * FIBRES[a, b])


@njit(fastmath=True)
def draw_strand(surface, line, sizes, turn, seed, shade, rough):
    """One strand of a thread, turning around the middle of the thread as it goes."""
    start, twist, fat, hold = turn
    last, far = len(line) - 1, 0.0
    side, old, old_size = (1.0, 0.0, 0.0), (0.0, 0.0, 0.0), 0.0
    for k in range(last + 1):
        a, b = line[max(0, k - 1)], line[min(last, k + 1)]
        way = unit3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
        if k == 0:
            side = unit3(-way[1], way[0], 1e-6)
        else:
            far += np.sqrt(((line[k] - line[k - 1]) ** 2).sum())
        # `side` is carried along the thread and always kept square to it
        dot = side[0] * way[0] + side[1] * way[1] + side[2] * way[2]
        side = unit3(side[0] - dot * way[0], side[1] - dot * way[1], side[2] - dot * way[2])
        ox = way[1] * side[2] - way[2] * side[1]  # square to both of them
        oy = way[2] * side[0] - way[0] * side[2]
        oz = way[0] * side[1] - way[1] * side[0]
        c = np.cos(start + twist * far) * hold * sizes[k]
        s = np.sin(start + twist * far) * hold * sizes[k]
        x, y = line[k, 0] + c * side[0] + s * ox, line[k, 1] + c * side[1] + s * oy
        new, size = (x, y, line[k, 2] + c * side[2] + s * oz), sizes[k] * fat
        if k > 0:
            dx, dy, dz = new[0] - old[0], new[1] - old[1], new[2] - old[2]
            way, place = unit3(dx, dy, dz), far / sizes[k] + seed * 7.7
            balls = int(np.ceil(np.sqrt(dx * dx + dy * dy + dz * dz) / max(0.6, size * 0.2)))
            for m in range(balls):
                f = (m + 0.5) / balls
                spot = (old[0] + dx * f, old[1] + dy * f, old[2] + dz * f)
                between = old_size + (size - old_size) * f
                draw_ball(surface, spot, between, way, place, seed, shade, rough)
        old, old_size = new, size


# How the strands of a thread share its thickness: how many, how thick, how far from the middle.
PLAIN, TWISTED = (1, 1.0, 0.0), (3, 0.56, 0.50)


def sew(surface: Surface, lines, sizes, shades, strands=PLAIN, twist=0.0, rough=0.0) -> None:
    """Lays stitches on the leather. `lines` has the middle of each one: stitches x points x 3.

    `twist` is how fast the strands turn, in radians for each pixel.
    """
    many, fat, hold = strands
    for n in range(len(lines)):
        for k in range(many):
            turn = (n * 1.9 + 2 * np.pi * k / many, twist, fat, hold)
            draw_strand(surface, lines[n], sizes[n], turn, n + k * 0.37, shades[n], rough)


# --- light ---------------------------------------------------------------------------------------


@njit(parallel=True, fastmath=True)
def lamplight(height, reach, soft):
    """How much of the lamp each pixel sees, 0 to 1: walk towards it and look what is in the way."""
    rows, columns = height.shape
    seen = np.ones((rows, columns), np.float32)
    dx, dy, rise = LAMP[0] / FLAT, LAMP[1] / FLAT, LAMP[2] / FLAT
    for i in prange(rows):
        for j in range(columns):
            clear, far = 1.0, 1.2
            while far < reach and clear > 0:
                a, b = int(i + dy * far + 0.5), int(j + dx * far + 0.5)
                if a < 0 or b < 0:
                    break
                # the lamp is not a dot, so what only just hides it hides half of it
                ray = height[i, j] + far * rise
                clear = min(clear, max(0.0, (ray - height[a, b]) / (far * soft) + 0.5))
                far += max(0.7, far * 0.07)
            seen[i, j] = clear
    return seen


@njit(parallel=True, fastmath=True)
def skylight(height, reach, ways=12, steps=9):
    """How much of the room each pixel sees: look for the horizon in twelve directions."""
    rows, columns = height.shape
    seen = np.ones((rows, columns), np.float32)
    grow = reach ** (1 / (steps - 1))
    for i in prange(rows):
        for j in range(columns):
            total, first = 0.0, ((i * 7 + j * 13) % 16) / 16
            for k in range(ways):
                angle = 2 * np.pi * (k + first) / ways
                dx, dy = np.cos(angle), np.sin(angle)
                horizon, far = 0.0, 1.5
                for _ in range(steps):
                    a, b = int(i + dy * far + 0.5), int(j + dx * far + 0.5)
                    if a < 0 or b < 0 or a >= rows or b >= columns:
                        break
                    horizon = max(horizon, (height[a, b] - height[i, j]) / far)
                    far *= grow
                total += 1 - horizon / np.sqrt(1 + horizon * horizon)
            seen[i, j] = total / ways
    return seen


# --- the ball ------------------------------------------------------------------------------------


class Ball(NamedTuple):
    """A sewn ball. The four colours of the small one all use the same."""

    look: Look
    x: np.ndarray  # 0 is the middle, 1 is the rim
    y: np.ndarray
    solid: np.ndarray  # where the ball is, and not the shirt
    surface: Surface
    pillow: np.ndarray  # the grain
    dark: np.ndarray  # how much darker the leather is in creases, pores and joins
    bare: np.ndarray  # 1 where a scuff took the skin off
    lamp: np.ndarray
    sky: np.ndarray


ROWS = (2.4, 7.2, 12.0)  # three rows of stitches on each side of the seam, in degrees
STITCHES = 58  # in each row, all the way round
PROUD = 0.02  # how high the seam stands, in parts of the radius
QUARTERS = ((1, 38), (-1, 128))  # the join in each half: which side of the seam, how far round

# The scuffs on the large ball: where and which way (as x, y and z), how long and how wide.
SCUFFS = (
    ((0.40, 0.36, 0.84), (0.81, -0.59, 0), 0.14, 0.045),
    ((0.48, 0.27, 0.84), (0.87, -0.49, 0), 0.08, 0.020),
    ((0.06, 0.76, 0.65), (0.96, 0.27, 0), 0.10, 0.030),
    ((0.72, -0.16, 0.68), (0.32, 0.95, 0), 0.07, 0.022),
    ((-0.80, 0.20, 0.57), (0.53, 0.85, 0), 0.06, 0.020),
)


def directions(look: Look) -> tuple:
    """Three directions of the seam: across it, down along it, and out of the ball at its middle."""
    turn, lean = np.radians(look.turn), np.radians(look.lean)
    tip = np.array([[np.cos(lean), -np.sin(lean), 0], [np.sin(lean), np.cos(lean), 0], [0, 0, 1]])
    across, middle = (-np.cos(turn), 0, np.sin(turn)), (np.sin(turn), 0, np.cos(turn))
    return tip @ across, tip @ (0, 1, 0), tip @ middle


def degrees_from(spots: np.ndarray, across: np.ndarray) -> np.ndarray:
    """How far each spot is from the line around the ball that `across` stands square to."""
    return np.degrees(np.arcsin(np.clip(spots @ across, -1, 1)))


def raised(away: np.ndarray) -> np.ndarray:
    """1 on the seam and 0 on the rest of the ball."""
    return 1 - step(ROWS[-1] + 1, ROWS[-1] + 3.6, np.abs(away))


def scatter(rng, many: int) -> np.ndarray:
    """Random spots, spread evenly over the ball."""
    spots = rng.normal(size=(many, 3))
    return spots / np.linalg.norm(spots, axis=1, keepdims=True)


def find_spots(x: np.ndarray, y: np.ndarray, look: Look) -> tuple:
    """Which spot of the ball each pixel shows, and how far that spot is from the middle.

    Spots are directions, so they lie on a ball with radius 1. From near you see the seam bulge out
    of the outline. How far out a pixel is depends on which spot it shows, and the other way round,
    so we start with a guess and correct it until both fit.
    """
    far, out = np.ones_like(x), np.hypot(x, y)
    for _ in range(8 if look.near else 1):
        z = np.sqrt(np.clip(far**2 - out**2, 1e-4, None))
        spots = np.stack([x, y, z], -1) / far[..., None]
        if look.near:
            far += (1 + PROUD * raised(degrees_from(spots, directions(look)[0])) - far) / 2
    return spots, far


def scuff(spots: np.ndarray, place, way, long: float, wide: float, start: int) -> np.ndarray:
    """How much of the skin is scraped off. The scratches are the picture of the fibres again."""
    along, across = (spots - place) @ way, spots @ np.cross(place, way)
    patch = np.clip(1 - (along / long) ** 2 - (across / wide) ** 2, 0, 1)
    a, b = (across * 430 + start).astype(int) & 255, (along * 640 + start).astype(int) & 255
    scratches = step(1, 2.3, FIBRES[a, b] + 1.9 * patch)
    return step(0, 0.25, patch) * (0.12 + 0.88 * scratches)


def plain_leather(rng, spots: np.ndarray, inside: np.ndarray) -> tuple:
    """The leather of a small ball: how high the grain and the bumps are, and how it looks."""
    pillow = np.ones(inside.shape)
    pillow[inside] = grain(spots[inside], scatter(rng, 15000), 0.016)
    bumps = 0.0006 * noise(rng, inside.shape, 9)
    return 0.0036 * pillow, bumps, pillow, 0.1 * (1 - pillow), np.zeros(inside.shape)


def near_leather(rng, spots: np.ndarray, inside: np.ndarray) -> tuple:
    """The same for the large ball: fine grain, creases that come and go, pores and scuffs."""
    shape, size = inside.shape, len(inside)
    wander = np.stack([hills(rng, shape, 0.016 * size) for _ in range(3)], -1)
    places = (spots + 0.006 * wander)[inside]  # without this the creases would be too straight

    def comes_and_goes(least: float) -> np.ndarray:
        return least + (1 - least) * step(-1.1, 1.5, hills(rng, shape, 0.03 * size))

    def pillows(many: int, crease: float, least: float) -> np.ndarray:
        pillow = np.ones(shape)
        pillow[inside] = grain(places, scatter(rng, many), crease)
        return 1 - (1 - ndimage.gaussian_filter(pillow, 1.7)) * comes_and_goes(least)

    # how many pillows, how wide the creases between them, and how much is left where they fade
    small, big = pillows(36000, 0.0095, 0.65), pillows(5000, 0.0125, 0.2)
    pores = np.zeros(shape)
    pores[inside] = bell(KDTree(scatter(rng, 9000)).query(spots[inside], workers=CORES)[0], 0.004)
    pores *= comes_and_goes(0.1)

    bare = np.zeros(shape)
    for n, (place, way, long, wide) in enumerate(SCUFFS):
        bare = np.maximum(bare, scuff(spots, place, way, long, wide, 105 * n))
    bare *= (0.6 * small + 0.4 * big) ** 3  # only the tops of the pillows get scraped

    skin = 0.0017 * small + 0.0016 * big - 0.0018 * pores - 0.0017 * bare
    bumps = 0.0019 * hills(rng, shape, 0.031 * size)
    dark = 0.28 * (1 - small) + 0.22 * (1 - big) + 0.45 * pores
    return skin, bumps, big, dark + 0.03 * hills(rng, shape, 0.11 * size), bare


def ball_leather(rng, spots: np.ndarray, inside: np.ndarray, look: Look) -> tuple:
    """How high the leather stands on the ball, in parts of its radius, and what it looks like."""
    across, down, middle = directions(look)
    away = degrees_from(spots, across)
    along = np.degrees(np.arctan2(spots @ down, spots @ middle))  # degrees along the seam

    leather = near_leather if look.near else plain_leather
    skin, bumps, pillow, dark, bare = leather(rng, spots, inside)

    # the seam stands proud, and each stitch pulls the leather down
    seam = raised(away)
    high = PROUD * seam + skin * (1 - 0.6 * seam) + bumps
    for k, row in enumerate(ROWS):
        under = np.cos(2 * np.pi * (along * STITCHES / 360 + k % 2 / 2))
        high -= 0.0045 * bell(np.abs(away) - row, 1.0) * (1 + 0.7 * under)
    high -= 0.02 * bell(away, 0.42)  # the halves of the ball meet here

    # each half is two quarters, and their join runs across it as a faint line: how wide, how deep
    # and how dark it is, and how much it wobbles
    wide, deep, darker, wobble = (0.36, 0.0065, 0.55, 60) if look.near else (0.55, 0.0017, 0.07, 0)
    for side, turn in QUARTERS if look.near else QUARTERS[:1]:
        turn = np.radians(turn)
        line = degrees_from(spots, np.cos(turn) * down - np.sin(turn) * middle) + wobble * bumps
        half = step(ROWS[-1] + 2, ROWS[-1] + 5, side * away)
        join = bell(line, wide) * half
        high, dark = high - deep * join, dark + darker * join
        if look.near:
            high += 0.0017 * bell(line, 1.2) * half  # the edges of the leather stand up a little
            dark += 0.05 * (line > 0) * half  # and no two pieces are quite the same red
    return np.where(inside, high, 0), pillow, dark, bare, seam


def ball_stitches(rng, look: Look) -> tuple:
    """The stitches we can see, on a ball with radius 1: the middle of each, and its thickness."""
    across, down, middle = directions(look)
    # how long a stitch is, how deep its ends dive into the leather, and how much thinner they get
    long, dive, thin, points = (0.435, 0.02, 0.2, 41) if look.near else (0.39, 0.008, 0.35, 15)
    lines, t = [], np.linspace(-1, 1, points)  # t goes from one end of a stitch to the other
    back = -0.25 if look.near else 0.02  # from near, some still show behind the outline
    for side in (-1, 1):
        for k, row in enumerate(ROWS):
            for n in range(STITCHES):
                centre = n + (k % 2) / 2 + (0.25 if side > 0 else 0)
                a = np.radians((centre + long * t) * 360 / STITCHES + rng.normal(0, 0.12))
                b = np.radians(side * row + 0.4 * t + rng.normal(0, 0.05))
                ring = np.outer(np.sin(a), down) + np.outer(np.cos(a), middle)
                stitch = np.outer(np.sin(b), across) + np.cos(b)[:, None] * ring
                if stitch[:, 2].min() > back:  # the others are on the back
                    lift = 1.019 + 0.006 * (1 - np.abs(t) ** 3) - dive * np.abs(t) ** 6
                    lines.append(stitch * lift[:, None])
    return np.array(lines), np.radians(0.78) * (1 - thin * np.abs(t) ** 4)


def sewn_ball(look: Look) -> Ball:
    rng = np.random.default_rng(3)
    size = look.size * look.fine
    zoom = size / (SMALL.size * SMALL.fine)  # lengths in pixels are for the small ball, times this
    radius = 0.45 * size  # the ball fills 90 % of the picture
    y, x = (np.mgrid[0:size, 0:size] + 0.5 - look.middle * size) / radius
    spots, far = find_spots(x, y, look)
    inside = np.hypot(x, y) < far
    z = spots[..., 2] * radius

    high, pillow, dark, bare, seam = ball_leather(rng, spots, inside, look)
    lines, thick = ball_stitches(rng, look)
    if look.near:
        # where the thread goes in there is a hole
        ends = np.concatenate([lines[:, 0], lines[:, -1]])
        ends /= np.linalg.norm(ends, axis=1, keepdims=True)
        high[inside] -= 0.007 * bell(KDTree(ends).query(spots[inside], workers=CORES)[0], 0.014)
    # a round ball faces away from its middle, so a spot is also the way the ball faces there
    surface = new_surface(np.where(inside, z * (1 + high), -radius), facing(high, spots, radius))
    lines = lines * radius + (look.middle * size - 0.5, look.middle * size - 0.5, 0)
    shades = np.clip(rng.normal(1, 0.05, len(lines)), 0.88, 1.1)
    thread = (TWISTED, 1.52 / (thick.max() * radius), 0.15) if look.near else (PLAIN, 0.0, 0.0)
    sew(surface, lines, [thick * radius] * len(lines), shades, *thread)

    # shadows here are short, so for them the ball is rolled out flat
    flat = np.where(inside, (surface.height - z) * spots[..., 2], 0)
    solid = inside
    if look.near:  # some stitches stick out of the outline
        solid = inside | (surface.thread > 0)
        flat[solid & ~inside] = 1.5 * PROUD * radius
    flat = flat.astype(np.float32)
    lamp = ndimage.gaussian_filter(lamplight(flat, 34.0 * zoom, 0.22 if look.near else 0.5), 1)
    lamp[(surface.thread == 0) & (seam < 0.02)] = 1  # the grain is too fine to cast one
    sky = ndimage.gaussian_filter(skylight(flat, 26.0 * zoom), 1)
    return Ball(look, x, y, solid, surface, pillow, dark, bare, lamp, sky)


def window(normal: np.ndarray) -> np.ndarray:
    """What the wax mirrors: the lamp is a big soft window, and the round ball bends it."""
    toward = (normal[..., 0] * LAMP[0] + normal[..., 1] * LAMP[1]) / FLAT
    beside = (normal[..., 0] * LAMP[1] - normal[..., 1] * LAMP[0]) / FLAT
    out, angle = np.hypot(toward, beside), np.arctan2(np.abs(beside), toward)
    return step(0.62, 0.83, out) * (1 - step(0.84, 0.985, out)) * (1 - step(0.3, 1.05, angle))


def photograph(ball: Ball, leather: str, thread: str) -> np.ndarray:
    """The ball in one colour: red, green, blue (already times alpha) and alpha."""
    look, x, y, normal = ball.look, ball.x, ball.y, ball.surface.normal
    out, sewn = np.hypot(x, y), ball.surface.thread[..., None].astype(float)
    skin = light(leather) * (1 - ball.dark)[..., None]
    skin += 0.58 * ball.bare[..., None] * (light('#cf7f6a') - skin)  # a scuff is paler and dry
    yarn = light(thread) * 1.1 * ball.surface.tone[..., None]

    # a big lamp close by reaches a little around the ball, so the far side is not black
    lit = np.clip((normal @ LAMP + look.around) / (1 + look.around), 0, None)
    lit *= look.deep + (1 - look.deep) * ball.lamp
    room = (look.deep + (1 - look.deep) * ball.sky) * (0.75 + 0.25 * normal[..., 2])
    amount = look.room * room + look.lamp * lit
    # the rim turns away from the lamp and mirrors the dark room, most of all at the lower right
    far_side = 0.45 + 0.55 * step(-0.5, 0.6, -(x * LAMP[0] + y * LAMP[1]) / FLAT)
    amount *= 1 - 0.5 * step(0.66, 1, out) * far_side
    colour = (skin * (1 - sewn) + yarn * sewn) * amount[..., None]

    glint = np.clip(normal @ HALFWAY, 0, 1)
    shine = 0.36 * window(normal) * (0.8 + 0.2 * ball.pillow) * step(CALM, CALM + 0.1, out)
    if look.near:
        # the thread is white, so it picks up red from the leather around it
        colour += 0.35 * sewn * ((1 - ball.sky) * lit)[..., None] * light(leather)
        # the wax mirrors a sharper window, and the grain sparkles
        shine = 1.4 * shine * window(normal) + 0.05 * glint**40 + 0.12 * glint**160
    shine = np.where(ball.surface.thread, 0.12 * glint**10, shine + 0.02 * glint**14)
    shine *= (0.3 + 0.7 * ball.lamp) * (1 - 0.85 * ball.bare)
    colour = squeeze(colour + shine[..., None] * WAX, 0.75, 1)

    # it lies on the shirt, so there is a small shadow to the lower right
    aside, begins, ends, dark = look.shadow
    solid = ball.solid.astype(float)
    shadow = 1 - step(begins, ends, np.hypot(x - aside, y - 1.12 * aside))
    shadow *= dark * (1 - solid)
    colour = colour * solid[..., None] + light('#14120f') * shadow[..., None]
    return np.dstack([colour, solid + shadow])


# --- the close-up --------------------------------------------------------------------------------

INNER, OUTER = 20, 55  # two rows of stitches on each side of the seam, this many pixels from it
EVERY = 56  # from one stitch to the next


def seam_at(y):
    """Where the seam is at each height. It bends a little, because the ball is round."""
    return 86 - 18 * ((y - 400) / 400) ** 2


def close_leather(rng, x: np.ndarray, y: np.ndarray) -> tuple:
    """How high the leather stands around the seam, and how dark its creases are."""
    right = x - seam_at(y)  # how far to the right of the seam
    off = np.abs(right)

    def pillows(gap: float, crease: float) -> np.ndarray:
        across, down = np.arange(-gap, WIDE + gap, gap), np.arange(-gap, TALL + gap, gap)
        seeds = np.stack(np.meshgrid(across, down)).reshape(2, -1).T
        seeds = seeds + rng.uniform(-0.5, 0.5, seeds.shape) * gap
        # the wax fills the creases, so they are soft
        return ndimage.gaussian_filter(grain(spots, seeds, crease), 0.8 * CLOSE_FINE)

    # without this the creases would be too straight
    wander = hills(rng, x.shape, 18 * CLOSE_FINE), hills(rng, x.shape, 18 * CLOSE_FINE)
    spots = np.stack([x + 3 * wander[0], y + 3 * wander[1]], -1)
    small, big = pillows(7, 4.2), pillows(24, 6)
    tight = 1 - 0.55 * np.exp(-((off / 62) ** 4))  # near the seam the leather is pulled flat
    high = (0.66 * small + 0.7 * big) * tight + 0.9 * hills(rng, x.shape, 36 * CLOSE_FINE)

    # two ridges with a row of stitches on both sides of each, and the join between them
    ridge = np.clip(1 - ((off - (INNER + OUTER) / 2) / 19.6) ** 2, 0, None) ** 1.3
    high += 12 * ridge * (1 + 0.1 * np.cos(2 * np.pi * y / EVERY)) + 3 * bell(off - OUTER - 15, 8)
    high += 3.4 * bell(off - 7, 4.2) - 7 * bell(off, 1.7)
    high -= 3.5 * bell(off - INNER, 5) + 3.5 * bell(off - OUTER, 6)
    # the thread gathers the leather into little folds
    folds = np.cos(2 * np.pi * (3 * y / EVERY + 0.6 * wander[0] + (right > 0) / 3))
    high += 0.9 * folds * bell(off - OUTER - 12, 13)
    return high, 1 - (0.22 * (1 - small) + 0.16 * (1 - big)) * tight


def close_stitches(rng) -> tuple:
    """The middle and the thickness of every stitch in the close-up."""
    lines, sizes, t = [], [], np.linspace(-1, 1, 41)
    for side in (-1, 1):
        for k, row in enumerate((INNER, OUTER)):
            for n in range(-1, TALL // EVERY + 2):
                centre = (n + 0.5 * k + (0.25 if side > 0 else 0)) * EVERY + rng.normal(0, 0.8)
                down = centre + 0.46 * EVERY * t
                over = seam_at(down) + side * row + 4.5 * t + rng.normal(0, 0.5)
                up = 4.5 + 5.5 * (1 - np.abs(t) ** 2.4) - 9.5 * np.abs(t) ** 7
                lines.append(np.stack([over, down, up], 1))
                sizes.append(8.2 * rng.normal(1, 0.02) * (1 - 0.18 * np.abs(t) ** 5))
    return np.array(lines), np.array(sizes)


def close_up(leather: str, thread: str) -> np.ndarray:
    """A small part of the red ball: the seam on the left, and calm leather for the words."""
    rng = np.random.default_rng(5)
    fine = CLOSE_FINE
    y, x = (np.mgrid[0 : TALL * fine, 0 : WIDE * fine].astype(np.float32) + 0.5) / fine

    high, creases = close_leather(rng, x, y)
    lines, sizes = close_stitches(rng)
    for over, down, _ in np.concatenate([lines[:, 0], lines[:, -1]]):
        # where the thread goes in there is a hole
        a, b = int(max(0, down - 26) * fine), int(max(0, over - 26) * fine)
        part = slice(a, a + 52 * fine), slice(b, b + 52 * fine)
        high[part] -= 5 * bell(np.hypot(x[part] - over, y[part] - down), 6.5)

    # this is a window on a big ball, so the leather slowly turns away from the lamp
    turned, tipped = -0.12 + 0.74 * x / WIDE, -0.1 + 0.2 * y / TALL
    base = np.stack([turned, tipped, np.sqrt(1 - turned**2 - tipped**2)], -1)
    surface = new_surface(ndimage.gaussian_filter(high, 0.8) * fine, facing(high, base, fine))
    shades = np.clip(rng.normal(1, 0.035, len(lines)), 0.9, 1.08)
    sew(surface, lines * fine - (0.5, 0.5, 0), sizes * fine, shades, TWISTED, 0.062, rough=0.15)

    lamp = lamplight(surface.height, 46.0 * fine, 0.2)
    sky = skylight(surface.height, 26.0 * fine) ** 1.15
    sewn = surface.thread.astype(np.float32)
    lit = np.clip((surface.normal @ LAMP + 0.15) / 1.15, 0, None) * lamp
    # light wanders inside the thread, but not inside the leather
    lit = np.where(sewn, 0.6 * lit + 0.4 * ndimage.gaussian_filter(lit, 2), lit)

    red, white = light(leather) * creases[..., None], light(thread) * surface.tone[..., None]
    own = np.where(sewn[..., None], white, red)
    colour = own * (0.78 * lit[..., None] * SUN + 0.42 * sky[..., None] * SKY)
    # the thread is white, so it picks up red from the leather around it
    colour += (0.5 * sewn * (1 - sky))[..., None] * light(leather)
    colour *= 1.35 * (1.06 - 0.55 * step(0.1, 1.05, x / WIDE + 0.1 * (y / TALL - 0.5)))[..., None]

    glint = np.clip(surface.normal @ HALFWAY, 0, 1)
    shine = (0.02 * glint**8 + 0.08 * glint**40 + 0.3 * glint**160) * (0.25 + 0.75 * lamp)
    shine = np.where(sewn, 0.1 * glint**24 * lamp, shine)
    # white words are printed right of the seam, so there the wax only shines as far as they allow
    words = step(OUTER + 14, OUTER + 36, x - seam_at(y))
    left = np.maximum(0.135 - colour @ BRIGHT, 1e-4)
    shine += words * (left * (1 - np.exp(-shine / left)) - shine)
    return squeeze(colour + shine[..., None] * WAX, 0.6, 1)


# --- saving --------------------------------------------------------------------------------------


def shrink(picture: np.ndarray, times: int) -> np.ndarray:
    """Each pixel becomes the average of the fine pixels it covers."""
    rows, columns, layers = picture.shape
    return picture.reshape(rows // times, times, columns // times, times, layers).mean((1, 3))


def save(picture: np.ndarray, name: str, quality: int, alpha_quality: int = 75) -> None:
    if picture.shape[2] == 4:
        alpha = picture[..., 3:]
        picture = np.dstack([screen(picture[..., :3] / np.maximum(alpha, 1e-3)), alpha])
    else:
        picture = screen(picture)
    path = OUT / f'{name}.webp'
    image = Image.fromarray((picture * 255 + 0.5).astype('uint8'))
    image.save(path, quality=quality, alpha_quality=alpha_quality, method=6)
    print(f'{path.name:18} {image.width}x{image.height} {path.stat().st_size / 1024:.1f} KB')


if __name__ == '__main__':
    set_num_threads(CORES)
    OUT.mkdir(parents=True, exist_ok=True)
    small = sewn_ball(SMALL)
    for name, (leather, thread) in BALLS.items():
        save(shrink(photograph(small, leather, thread), SMALL.fine), name, quality=80)
    large = photograph(sewn_ball(LARGE), *BIG_RED)
    # its shadow can do with a little less, which leaves more of the file for the leather
    save(shrink(large, LARGE.fine), 'ball-large', quality=58, alpha_quality=73)
    save(shrink(close_up(*CLOSE_UP), CLOSE_FINE), 'leather', quality=42)
