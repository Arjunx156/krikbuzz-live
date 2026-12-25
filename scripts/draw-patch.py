# Draws the cricket ground as a round patch: wool grass, a cotton rope and a stitched edge.
# Run it with: uv run scripts/draw-patch.py
#
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "numba", "pillow"]
# ///
"""Everything in the picture is thread, and a thread is a row of little balls laid close together.

Where threads cross, each pixel keeps the ball that is highest. Then one lamp is switched on.
Distances are the page's own: the middle is 0, the rope is 100 away, and 100 is 66 metres.
The seeds are fixed: the same patch every time.
"""

import os
from pathlib import Path

import numpy as np
from numba import njit, prange, set_num_threads
from PIL import Image
from scipy import ndimage
from scipy.spatial import KDTree

OUT = Path(__file__).parent.parent / 'apps/web/kit'

METRE = 100 / 66
HALF = 112  # the picture shows this much on each side of the middle
FINE = 3600  # pixels across while drawing, three times the big picture
SCALE = FINE / (2 * HALF)  # pixels for each unit
TURN = np.radians(24)  # how far the pitch is turned, clockwise, the same as in Ground.tsx

ROPE = 100.0
EDGE = (104.0, 109.5)  # where the stitched edge begins and ends
STUMPS = 10.06 * METRE  # from the middle, along the pitch
CREASE = 8.84 * METRE
SIDE = 3.05 / 2 * METRE  # from the middle of the pitch to its side
CIRCLE = 27.43 * METRE
STRIPE = 2 * ROPE / 11  # eleven stripes from rope to rope
WOOL_ROW = STRIPE / 8

# Every colour of thread, and how much it shines.
THREADS = {
    'backing': ('#1a2b12', 0.0),
    'light wool': ('#62903d', 0.0),
    'light wool 2': ('#528034', 0.0),
    'light hair': ('#7ca255', 0.0),
    'dark wool': ('#3c682c', 0.0),
    'dark wool 2': ('#315a27', 0.0),
    'dark hair': ('#577e43', 0.0),
    'outer wool': ('#376a30', 0.0),
    'outer wool 2': ('#2e5c29', 0.0),
    'outer hair': ('#4c7540', 0.0),
    'cotton': ('#f1eee4', 0.05),
    'tie': ('#d3c8a8', 0.08),
    'edge': ('#e6e1cf', 0.20),
    'edge core': ('#b9b29c', 0.0),
    'tan': ('#c9a970', 0.26),
    'white': ('#f1eee4', 0.08),
    'running stitch': ('#cfd0bd', 0.05),
}
NAMES = list(THREADS)

# What each pixel remembers about the thread on top of it: how high it is, how much it faces the
# lamp, how steep it is there, how much it glints, and how light this bit of thread is.
HEIGHT, FACING, STEEP, GLINT, TONE = range(5)


def unit(v: tuple) -> np.ndarray:
    return np.array(v, float) / np.linalg.norm(v)


LAMP = unit((-0.55, -0.62, 0.62))  # from the upper left. x is right, y is down, z is towards you
HALFWAY = unit(LAMP + (0, 0, 1))  # half way between the lamp and the eye, where shiny things glint


def light(colour: str) -> np.ndarray:
    """A hex colour as amounts of light, which is what adds and multiplies the way lamps do."""
    c = np.array([int(colour[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def screen(c: np.ndarray) -> np.ndarray:
    """The way back: amounts of light to what a screen wants."""
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def turned(across, along):
    """A spot measured across and along the pitch, as x and y on the picture."""
    c, s = np.cos(TURN), np.sin(TURN)
    return across * c - along * s, across * s + along * c


def fibres(size: int = 256) -> np.ndarray:
    """A small picture of fibres lying side by side. It is wrapped around every thread."""
    rng = np.random.default_rng(1)

    def streaks(wide: float, long: float) -> np.ndarray:
        soft = ndimage.gaussian_filter(rng.standard_normal((size, size)), (wide, long), mode='wrap')
        return soft / soft.std()

    return (0.75 * streaks(0.8, 14) + 0.45 * streaks(3, 24)).astype(np.float32)


FIBRES = fibres()


# --- drawing threads -----------------------------------------------------------------------------


@njit(fastmath=True)
def unit3(x, y, z):
    n = np.sqrt(x * x + y * y + z * z) + 1e-9
    return x / n, y / n, z / n


@njit(fastmath=True)
def draw_ball(pixels, colours, band, spot, size, way, place, glint, look):
    """One ball of a thread that runs `way`, drawn where it is higher than what is there already."""
    colour, tone, rough = look
    x, y, z = spot
    top, bottom = max(band[0], int(np.ceil(y - size))), min(band[1], int(np.floor(y + size)) + 1)
    flat = np.sqrt(way[0] ** 2 + way[1] ** 2) + 1e-6
    for i in range(top, bottom):
        for j in range(max(0, int(np.ceil(x - size))), min(FINE, int(np.floor(x + size)) + 1)):
            nx, ny = (j - x) / size, (i - y) / size
            left = 1 - nx * nx - ny * ny
            if left <= 0:
                continue
            nz = np.sqrt(left)
            if z + nz * size <= pixels[i, j, HEIGHT]:
                continue
            fibre = 0.0
            if rough > 0:  # look up the fibre here, and tip the surface a little towards the next
                side = max(-1.0, min(1.0, (nx * way[1] - ny * way[0]) / flat))
                a, b = int(np.arcsin(side) * 40 + place * 25) & 255, int(place * 100) & 255
                fibre = FIBRES[a, b]
                tip = (FIBRES[(a + 1) & 255, b] - FIBRES[(a - 1) & 255, b]) * rough / flat
                nx, ny, nz = unit3(nx + tip * way[1], ny - tip * way[0], nz)
            pixels[i, j, HEIGHT] = z + np.sqrt(left) * size
            pixels[i, j, FACING] = nx * LAMP[0] + ny * LAMP[1] + nz * LAMP[2]
            pixels[i, j, STEEP] = 1 - nz
            pixels[i, j, GLINT] = glint
            pixels[i, j, TONE] = tone * (1 + rough * fibre)
            colours[i, j] = colour


@njit(fastmath=True)
def draw_strand(pixels, colours, band, line, sizes, turn, seed, look):
    """One strand of a thread, turning around the middle of the thread as it goes."""
    start, twist, fat, hold = turn
    last, far = len(line) - 1, 0.0
    side = (1.0, 0.0, 0.0)
    old, old_size = (0.0, 0.0, 0.0), 0.0
    for k in range(last + 1):
        a, b = line[max(0, k - 1)], line[min(last, k + 1)]
        way = unit3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
        if k == 0:
            side = unit3(-way[1], way[0], 1e-6)
        else:
            step = line[k] - line[k - 1]
            far += np.sqrt((step * step).sum())
        # `side` is carried along the thread and always kept square to it
        dot = side[0] * way[0] + side[1] * way[1] + side[2] * way[2]
        side = unit3(side[0] - dot * way[0], side[1] - dot * way[1], side[2] - dot * way[2])
        ox = way[1] * side[2] - way[2] * side[1]  # square to both of them
        oy = way[2] * side[0] - way[0] * side[2]
        oz = way[0] * side[1] - way[1] * side[0]
        angle = start + twist * far
        c, s = np.cos(angle) * hold * sizes[k], np.sin(angle) * hold * sizes[k]
        x = line[k, 0] + c * side[0] + s * ox
        y = line[k, 1] + c * side[1] + s * oy
        z = line[k, 2] + c * side[2] + s * oz
        new = (x * SCALE - 0.5, y * SCALE - 0.5, z * SCALE)
        size = max(0.55, sizes[k] * fat * SCALE)
        near = max(new[1], old[1]) + size >= band[0] and min(new[1], old[1]) - size <= band[1]
        if k > 0 and near:
            dx, dy, dz = new[0] - old[0], new[1] - old[1], new[2] - old[2]
            way, place = unit3(dx, dy, dz), far + seed * 1.7
            # a shiny thread glints where it lies square to the half way direction
            dot = way[0] * HALFWAY[0] + way[1] * HALFWAY[1] + way[2] * HALFWAY[2]
            glint = max(0.0, 1 - dot * dot) ** 18
            balls = int(np.ceil(np.sqrt(dx * dx + dy * dy + dz * dz) / max(0.6, size * 0.28)))
            for m in range(balls):
                f = (m + 0.5) / balls
                spot = (old[0] + dx * f, old[1] + dy * f, old[2] + dz * f)
                between = old_size + (size - old_size) * f
                draw_ball(pixels, colours, band, spot, between, way, place, glint, look)
        old, old_size = new, size


@njit(parallel=True, fastmath=True)
def draw_threads(pixels, colours, lines, sizes, colour, tone, strands, twist, start, rough):
    """Draws many threads. The picture is cut into bands, so each core has its own rows to draw."""
    plies, fat, hold = strands
    bands = 48
    rows = FINE // bands
    for number in prange(bands):
        band = (number * rows, (number + 1) * rows)
        for n in range(len(lines)):
            line = lines[n]
            reach = sizes[n].max() * 1.3 * SCALE + 1
            top, bottom = line[:, 1].min() * SCALE - reach, line[:, 1].max() * SCALE + reach
            if bottom < band[0] or top > band[1]:
                continue
            for p in range(plies):
                look = (colour[p % len(colour)], tone[n], rough)
                turn = (start[n] + 2 * np.pi * p / plies, twist[n], fat, hold)
                draw_strand(pixels, colours, band, line, sizes[n], turn, n + p * 0.6, look)


# How the strands of a thread share its thickness: how many, how thick, how far from the middle.
PLIES = {1: (1, 1.0, 0.0), 2: (2, 0.70, 0.44), 3: (3, 0.56, 0.50), 7: (7, 0.36, 0.66)}

pixels = np.zeros((FINE, FINE, 5), np.float32)
colours = np.zeros((FINE, FINE), np.uint8)


def lay(lines, size, *names, tone=1.0, plies=1, twist=0.0, start=0.0, rough=0.05) -> None:
    """Lays threads on the picture. `lines` has the middle of each one: threads x points x 3.

    `size` is half the thickness. `twist` is how fast the strands turn, in radians for each unit.
    """
    lines = np.array(lines, np.float32)
    lines[..., :2] += HALF
    many = len(lines)

    def each(v):
        return np.broadcast_to(np.asarray(v, np.float32), many).copy()

    size = np.asarray(size, np.float32)
    size = np.broadcast_to(size if size.ndim == 2 else size.reshape(-1, 1), lines.shape[:2]).copy()
    colour = np.array([NAMES.index(name) for name in names])
    tone, twist, start = each(tone), each(twist), each(start)
    draw_threads(pixels, colours, lines, size, colour, tone, PLIES[plies], twist, start, rough)


def join(x, y, z) -> np.ndarray:
    return np.stack(np.broadcast_arrays(x, y, z), -1)


# --- the grass -----------------------------------------------------------------------------------


def wool(rng, x, y, way, high, lean, yarn: float, wide: float, name: str) -> None:
    """Loops of yarn that stand on the cloth at x, y, and the loose hairs on them.

    `way` is the way each loop faces, `wide` how far apart its feet are, and `lean` how far its top
    is pushed over.
    """
    n = len(x)
    across = -np.cos(np.linspace(0.09, 0.91, 22) * np.pi)  # from one foot of the loop to the other
    up = 1 - np.abs(across) ** 2.6
    out = across * wide / 2 * (1 + 0.35 * np.sin(np.pi * up)) * rng.uniform(0.85, 1.2, (n, 1))
    over = up**1.4
    lines = join(
        x[:, None] + np.cos(way)[:, None] * out + lean[0][:, None] * over,
        y[:, None] + np.sin(way)[:, None] * out + lean[1][:, None] * over,
        high[:, None] * up,
    )
    size = yarn * rng.normal(1, 0.05, (n, 1)) * (1 + 0.1 * up)  # yarn opens a little at the top
    tone = np.clip(rng.normal(1, 0.06, n), 0.82, 1.18)
    twist, start = 1.2 * rng.uniform(0.85, 1.2, n), rng.uniform(0, 7, n)
    greens = f'{name} wool', f'{name} wool 2'
    lay(lines, size, *greens, tone=tone, plies=3, twist=twist, start=start, rough=0.13)

    many = n * 20
    loop, at = rng.integers(0, n, many), rng.integers(4, 18, many)
    along = lines[loop, at + 1] - lines[loop, at - 1]
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    away = np.cross(along, rng.normal(size=(many, 3)))
    away /= np.linalg.norm(away, axis=1, keepdims=True)
    root = lines[loop, at] + away * yarn * 0.92
    grow = along * rng.choice([-1, 1], (many, 1)) + away * 0.5
    t = np.linspace(0, 1, 7)[:, None]
    hair = root[:, None] + grow[:, None] * rng.uniform(0.25, 0.85, (many, 1, 1)) * t
    hair += rng.normal(0, 0.28, (many, 1, 3)) * t * t  # no hair is straight
    lay(hair, 0.03, f'{name} hair', tone=tone[loop] * rng.uniform(0.8, 1.15, many), rough=0)


def stripes(rng, stitches, mown, gap, lean, slant, wide, name) -> None:
    """Every second stripe of grass. `mown` is 1 or -1: the way the wool leans along the pitch.

    `gap` is from loop to loop, `lean` how far they lean, `slant` how many degrees they turn.
    """
    rows = (np.arange(-46, 46) + 0.5) * WOOL_ROW
    rows = rows[(-1) ** np.round(rows / STRIPE) == -mown]
    across, along = np.meshgrid(rows, np.arange(-104, 104, gap), indexing='ij')
    along = along + rng.uniform(0, gap, (len(rows), 1))
    across = across + 0.12 * np.sin(along / 9 + rows[:, None])  # nobody sews quite straight
    here = np.stack([across.ravel(), along.ravel()])
    n = here.shape[1]
    here += rng.normal(0, 0.13, (2, n))
    lean = rng.normal(0, 0.2, (2, n)) + np.array([[0], [lean * mown]])
    high = 3.2 * rng.normal(1, 0.06, n)

    # the wool gives way under the running stitch, and bulges on both sides of it
    far, nearest = stitches.query((here + lean).T)
    pressed = np.exp(-((far / 1.05) ** 2))
    high *= 1 - 0.5 * pressed
    lean += (here + lean - stitches.data[nearest].T) / (far + 1e-6) * pressed * 0.5

    # around the pitch it is combed away, so the pitch has a clean outline
    a, b = np.abs(here)
    beside, behind = (b < STUMPS + 0.4) & (a > SIDE - 0.2), (a < SIDE + 0.4) & (b > STUMPS - 0.3)
    for axis, near, least in ((0, beside, SIDE + 1.2), (1, behind, STUMPS + 1.1)):
        tip = np.sign(here[axis]) * np.maximum(np.abs(here[axis] + lean[axis]), least)
        lean[axis] = np.where(near, tip - here[axis], lean[axis])
    under = (a < SIDE - 0.2) & (b < STUMPS - 0.3)

    x, y = turned(*here)
    out = np.hypot(x, y)
    high[np.abs(out - ROPE) < 2] = 1.6  # the rope lies on it
    way = TURN + np.pi / 2 + np.radians(slant * mown + rng.normal(0, 11, n))
    k = (out < 101.2) & ~under
    wool(rng, x[k], y[k], way[k], high[k], np.stack(turned(*lean))[:, k], 1.04, wide, name)


def grass(stitches: list) -> None:
    rng = np.random.default_rng(3)
    sewn = KDTree(np.concatenate(stitches))
    # the light stripes lean away from the lamp, so their backs catch it
    stripes(rng, sewn, mown=1, gap=1.85, lean=1.8, slant=14, wide=1.85, name='light')
    stripes(rng, sewn, mown=-1, gap=1.7, lean=1.3, slant=27, wide=1.5, name='dark')

    # one round of darker wool between the rope and the edge
    n = 440
    a = np.arange(n) * 2 * np.pi / n + rng.normal(0, 0.0012, n)
    out = 102.75 + rng.normal(0, 0.12, n)
    over, on = rng.normal(0, 0.25, n), rng.normal(0.5, 0.25, n)
    lean = np.stack([over * np.cos(a) - on * np.sin(a), over * np.sin(a) + on * np.cos(a)])
    way = a + np.pi / 2 + np.radians(rng.normal(24, 14, n))
    high = 2.9 * rng.normal(1, 0.05, n)
    wool(rng, out * np.cos(a), out * np.sin(a), way, high, lean, 0.9, 1.5, 'outer')


# --- what is sewn on it --------------------------------------------------------------------------


def circle_stitches(stitch: float = 3.3, gap: float = 3.2) -> list:
    """The 30 yard circle as stitches, each a row of spots across and along the pitch.

    It is two half circles around the stumps with straight lines between them.
    """
    half, straight = np.pi * CIRCLE, 2 * STUMPS
    total = 2 * (half + straight)
    count = round(total / (stitch + gap))
    stitches = []
    for start in np.arange(count) * total / count:
        far = (start + np.linspace(0, stitch, 12)) % total
        second = far >= total / 2  # the second half is the first one turned right round
        far = far % (total / 2)
        a = np.minimum(far, half) / CIRCLE
        across = -CIRCLE * np.cos(a)
        along = -STUMPS - CIRCLE * np.sin(a) + np.maximum(far - half, 0)
        flip = np.where(second, -1, 1)
        stitches.append(np.stack([across * flip, along * flip], 1))
    return stitches


def running_stitch(stitches: list) -> None:
    t = np.linspace(-1, 1, 12)
    lines = [join(*turned(s[:, 0], s[:, 1]), 3.7 - 3 * np.abs(t) ** 5) for s in stitches]
    lay(lines, 0.36, 'running stitch', plies=2, twist=2.2, start=np.arange(len(lines)), rough=0.08)


def pitch_height(across):
    """The pitch is padded: flat on top, and round at the sides."""
    a = np.abs(across) / SIDE
    return 3.2 + 1.35 * (1 - np.minimum(a, 1) ** 4) - 7 * np.maximum(a - 1, 0)


def pitch() -> None:
    rng = np.random.default_rng(4)
    long, thread = 6.4, 0.25
    lines, tones = [], []
    t = np.linspace(0, 1, 34)
    for i, across in enumerate(np.linspace(-SIDE + thread, SIDE - thread, 12)):
        # satin stitches end to end, and each row starts somewhere else, like bricks in a wall
        for begin in np.arange(-STUMPS - long * (0, 0.5, 0.25, 0.75)[i % 4], STUMPS, long):
            a, b = max(begin, -STUMPS), min(begin + long, STUMPS)
            if b - a < 0.9:
                continue
            from_end = np.minimum(t, 1 - t) * (b - a)
            high = pitch_height(across) - 0.26 * np.exp(-from_end / 0.22) + 0.1 * np.sin(np.pi * t)
            sway = rng.normal(0, 0.012) + (t - 0.5) * rng.normal(0, 0.02)
            lines.append(join(*turned(across + sway, a + (b - a) * t), high))
            tones.append(np.clip(rng.normal(1, 0.025), 0.92, 1.07))
    lay(lines, thread, 'tan', tone=tones)

    def line(a: tuple, b: tuple, size: float) -> None:
        """A white thread from one spot to another, over the pitch and down at both ends."""
        t = np.linspace(0, 1, 60)
        across, along = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
        dive = 1.2 * np.exp(-np.minimum(t, 1 - t) * 16)
        high = np.maximum(pitch_height(across), 3.9) + 0.3 - dive
        lay([join(*turned(across, along), high)], size, 'white', plies=2, twist=4.5)

    knot = np.linspace(0, 1, 50)
    turns = 2 * np.pi * 2.6 * knot
    for end in (-1, 1):
        for d in (-0.19, 0.19):
            line((-2.85, end * CREASE + d), (2.85, end * CREASE + d), 0.20)
        for side in (-1.98, 1.98):
            line((side, end * (CREASE + 0.16)), (side, end * STUMPS), 0.17)
        for across in (-0.85, 0, 0.85):  # the stumps are three knots
            x, y = turned(across, end * (STUMPS - 0.44))
            wide = 0.23 - 0.05 * knot
            high = pitch_height(0) + 0.16 + 0.42 * knot
            lay([join(x + wide * np.cos(turns), y + wide * np.sin(turns), high)], 0.19, 'white')


def rope(size: float = 1.75, high: float = 4.05) -> None:
    rng = np.random.default_rng(1)
    a = np.linspace(0, 2 * np.pi, 9000)
    ties = np.arange(24) * 2 * np.pi / 24 + rng.normal(0, 0.01, 24) + 0.07
    pinch = np.ones_like(a)  # a tie pulls the rope in a little
    for tie in ties:
        gap = (a - tie + np.pi) % (2 * np.pi) - np.pi
        pinch -= 0.13 * np.exp(-((gap * ROPE / 0.8) ** 2))

    # three strands turn one way, and the seven yarns in each turn the other way
    turn = 2 * np.pi * np.arange(3)[:, None] / 3 + 51 * a
    out = ROPE + size * 0.5 * np.cos(turn) * pinch
    strands = join(out * np.cos(a), out * np.sin(a), high + size * 0.5 * np.sin(turn) * pinch)
    thick = np.broadcast_to(size * 0.52 * pinch, (3, len(a)))
    lay(strands, thick, 'cotton', tone=(0.97, 1, 1.03), plies=7, twist=104 / ROPE, rough=0.07)
    lay(strands, thick * 0.66, 'cotton', tone=0.85)

    n = 2600  # loose cotton hairs
    a, b = rng.uniform(0, 2 * np.pi, n), rng.uniform(0.12, 0.88, n) * np.pi
    out = ROPE + size * np.cos(b)
    root = join(out * np.cos(a), out * np.sin(a), high + size * np.sin(b))
    grow = join(-np.sin(a), np.cos(a), 0) * rng.choice([-1, 1], (n, 1)) + rng.normal(0, 0.5, (n, 3))
    t = np.linspace(0, 1, 7)[:, None]
    hair = root[:, None] + grow[:, None] * rng.uniform(0.3, 0.9, (n, 1, 1)) * t
    lay(hair + rng.normal(0, 0.3, (n, 1, 3)) * t * t, 0.028, 'cotton', tone=0.9, rough=0)

    # the small slanted stitches that hold it down go into the wool on both sides
    reach = size * 0.9 + 0.17
    across = np.linspace(-1.16, 1.16, 40) * reach
    over = np.sqrt(np.maximum(reach**2 - across**2, 0)) - 2 * np.maximum(np.abs(across) - reach, 0)
    for tie in ties:
        a, out = tie - 1.3 * across / reach / ROPE, ROPE + across
        stitch = join(out * np.cos(a), out * np.sin(a), high + over)
        lay([stitch], 0.33, 'tie', plies=2, twist=4, start=rng.uniform(0, 6))


def edge(count: int = 900, thread: float = 0.40) -> None:
    """The thread that is wrapped around the rim, close together and a little slanted."""
    rng = np.random.default_rng(2)
    middle, half = (EDGE[0] + EDGE[1]) / 2, (EDGE[1] - EDGE[0]) / 2
    a = np.linspace(0, 2 * np.pi, 6000)
    lay([join(middle * np.cos(a), middle * np.sin(a), 1.65)], half - 0.4, 'edge core', tone=0.8)

    a = (np.arange(count) + rng.normal(0, 0.07, count)) * 2 * np.pi / count
    around = np.linspace(-0.1, 1.1, 56) * np.pi
    out = middle - (half - thread + rng.normal(0, 0.045, (count, 1))) * np.cos(around)
    high = 1.9 + (2.9 - thread + rng.normal(0, 0.05, (count, 1))) * np.sin(around)
    a = a[:, None] - 1.15 * np.cos(around) / middle + rng.normal(0, 0.0005, (count, 1))
    lines, size = join(out * np.cos(a), out * np.sin(a), high), thread * rng.normal(1, 0.03, count)
    tone, start = np.clip(rng.normal(1, 0.03, count), 0.9, 1.08), rng.normal(0, 0.35, count)
    lay(lines, size, 'edge', tone=tone, plies=2, twist=0.55, start=start)


# --- switching the lamp on -----------------------------------------------------------------------


@njit(parallel=True, fastmath=True)
def lamplight(height, reach, soft):
    """How much of the lamp each pixel sees, 0 to 1: walk towards it and look what is in the way."""
    size = len(height)
    seen = np.ones((size, size), np.float32)
    flat = np.sqrt(LAMP[0] ** 2 + LAMP[1] ** 2)
    dx, dy, rise = LAMP[0] / flat, LAMP[1] / flat, LAMP[2] / flat
    for i in prange(size):
        for j in range(size):
            if height[i, j] <= 0:
                continue
            clear, far = 1.0, 1.2
            while far < reach and clear > 0:
                y, x = i + dy * far, j + dx * far
                if y < 0 or x < 0:
                    break
                a, b = int(y), int(x)
                fy, fx = y - a, x - b
                upper = height[a, b] * (1 - fx) + height[a, b + 1] * fx
                lower = height[a + 1, b] * (1 - fx) + height[a + 1, b + 1] * fx
                there = upper * (1 - fy) + lower * fy
                ray = height[i, j] + far * rise
                # the lamp is not a dot, so what only just hides it hides half of it
                clear = min(clear, max(0.0, (ray - there) / (far * soft) + 0.5))
                far += max(1.0, far * 0.09)
            seen[i, j] = clear
    return seen


@njit(parallel=True, fastmath=True)
def skylight(height, reach, ways=10, steps=9):
    """How much of the sky each pixel sees: look for the horizon in ten directions."""
    size = len(height)
    seen = np.ones((size, size), np.float32)
    grow = reach ** (1 / (steps - 1))
    for i in prange(size):
        for j in range(size):
            total, first = 0.0, ((i * 7 + j * 13) % 16) / 16
            for k in range(ways):
                angle = 2 * np.pi * (k + first) / ways
                dx, dy = np.cos(angle), np.sin(angle)
                horizon, far = 0.0, 1.5
                for _ in range(steps):
                    a, b = int(i + dy * far + 0.5), int(j + dx * far + 0.5)
                    if a < 0 or b < 0 or a >= size or b >= size:
                        break
                    horizon = max(horizon, (height[a, b] - height[i, j]) / far)
                    far *= grow
                total += 1 - horizon / np.sqrt(1 + horizon * horizon)
            seen[i, j] = total / ways
    return seen


@njit(parallel=True, fastmath=True)
def mix(pixels, colours, lamp, soft_lamp, seen, sky, paint, shine):
    """Colour times light, for every pixel."""
    size = len(pixels)
    out = np.zeros((size, size, 3), np.float32)
    warm, cool = (1.03, 1.0, 0.94), (0.95, 1.0, 1.07)  # the lamp and the sky
    for i in prange(size):
        for j in range(size):
            if pixels[i, j, HEIGHT] <= 0:
                continue
            colour, open_sky = colours[i, j], sky[i, j]
            lit = 0.5 * lamp[i, j] + 0.5 * soft_lamp[i, j]  # light wanders inside the wool
            fuzz = 0.1 * pixels[i, j, STEEP] ** 2 * lit
            facing = min(1.0, max(0.0, pixels[i, j, FACING] * 3))
            glint = shine[colour] * pixels[i, j, GLINT] * seen[i, j] * facing
            for c in range(3):
                own = paint[colour, c] * pixels[i, j, TONE]
                # deep between threads the light has bounced around and taken on their colour. The
                # numbers are a curve fitted to real bounces by Jimenez and others in 2016
                p = own * 0.8
                k3, k2, k1 = 2.0404 * p - 0.3324, 0.6417 - 4.7951 * p, 2.7552 * p + 0.6903
                bounced = ((k3 * open_sky + k2) * open_sky + k1) * open_sky
                around = 0.42 * max(open_sky, bounced) * cool[c]
                out[i, j, c] = own * (1.135 * lit * warm[c] + around) + fuzz * np.sqrt(own) + glint
    return out


def squeeze(v: np.ndarray, knee: float, top: float) -> np.ndarray:
    """Like film: above the knee, light is squeezed and not cut off, so nothing passes the top."""
    room = top - knee
    return np.where(v < knee, v, top - room * np.exp(-np.maximum(v - knee, 0) / room))


def develop() -> np.ndarray:
    """The finished picture: red, green, blue (already times alpha) and alpha."""
    height = pixels[..., HEIGHT].copy()
    seen = lamplight(height, 5.5 * SCALE, 0.22)
    sky = skylight(height, 3.2 * SCALE)
    lamp = np.clip((pixels[..., FACING] + 0.25) / 1.25, 0, None) * seen
    soft = ndimage.uniform_filter(ndimage.uniform_filter(lamp, 7), 7)
    paint = np.array([light(colour) for colour, _ in THREADS.values()])
    shine = np.array([s for _, s in THREADS.values()])
    picture = mix(pixels, colours, lamp, soft, seen, sky, paint, shine)

    y, x = (np.mgrid[0:FINE, 0:FINE].astype(np.float32) + 0.5) / SCALE - HALF
    out = np.hypot(x, y)
    # nearer the lamp is a little brighter, and the grass is darker close to the rope
    near = 1 + 0.07 * (x * LAMP[0] + y * LAMP[1]) / 100
    near *= 1 - 0.12 * np.exp(-np.maximum(98.2 - out, 0) / 5) * (out < 99)
    picture *= near[..., None]
    # white shots are drawn over the grass, so the brightest bits of wool are held back
    bright = picture @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    wool = (colours > 0) & (colours <= NAMES.index('outer hair'))
    held = np.where(wool, squeeze(bright, 0.15, 0.26) / np.maximum(bright, 1e-6), 1)
    picture = squeeze(picture * held[..., None], 0.55, 1)

    # the shadow on the shirt lies to the lower right, and is gone before 112
    solid = ((height > 0.5) & (out < 110.2)).astype(np.float32)
    shadow = np.clip(0.5 - (np.hypot(x - 0.95, y - 1.08) - 109.3) / 2, 0, 1)
    shadow = shadow**2 * (3 - 2 * shadow) * 0.62 * np.clip((111.9 - out) / 1.2, 0, 1)
    shadow *= 1 - solid
    picture = picture * solid[..., None] + shadow[..., None] * light('#1a1817')
    return np.dstack([picture, solid + shadow]).astype(np.float32)


def save(picture: np.ndarray, name: str, size: int, quality: int) -> None:
    """Shrinks the picture and saves it."""
    layers = [Image.fromarray(picture[..., k]) for k in range(4)]
    layers = [layer.resize((size, size), Image.Resampling.LANCZOS) for layer in layers]
    small = np.dstack([np.asarray(layer) for layer in layers])
    # the finest hairs in the grass cost a lot of bytes and nobody sees them, so they are softened
    y, x = (np.mgrid[0:size, 0:size] + 0.5) * 2 * HALF / size - HALF
    grass = np.clip((97.5 - np.hypot(x, y)) * 2, 0, 1)[..., None]
    small = small * (1 - grass) + ndimage.gaussian_filter(small, (0.5, 0.5, 0)) * grass

    alpha = np.clip(small[..., 3:], 0, 1)
    colour = screen(small[..., :3] / np.maximum(alpha, 1e-3))
    image = Image.fromarray((np.dstack([colour, alpha]) * 255 + 0.5).astype('uint8'))
    path = OUT / f'{name}.webp'
    image.save(path, quality=quality, alpha_quality=75, method=6)
    print(f'{path.name:18} {size}x{size} {path.stat().st_size / 1024:.1f} KB')


if __name__ == '__main__':
    set_num_threads(max(1, (os.cpu_count() or 2) // 2 - 1))  # leave the other half of the machine
    OUT.mkdir(parents=True, exist_ok=True)
    y, x = (np.mgrid[0:FINE, 0:FINE] + 0.5) / SCALE - HALF
    pixels[..., HEIGHT] = np.where(np.hypot(x, y) < 105, 0.9, 0)  # the cloth the wool stands on
    pixels[..., FACING], pixels[..., TONE] = LAMP[2], 1

    stitches = circle_stitches()
    grass(stitches)
    running_stitch(stitches)
    pitch()
    rope()
    edge()
    picture = develop()
    save(picture, 'ground', 1200, quality=36)
    save(picture, 'ground-small', 760, quality=30)
    save(picture, 'ground-tiny', 192, quality=80)  # for buttons
