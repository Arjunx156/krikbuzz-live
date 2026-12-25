# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow"]
# ///
"""Draws the cricket ground behind the score: uv run scripts/draw-ground.py

Everything is in metres, measured from the middle of a real sized ground, so the picture is ours and
the page knows exactly where each shot landed on it. The seeds are fixed: the same ground every time.
"""

from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

OUT = Path(__file__).parent.parent / "apps/web/ground"

ROPE = 66.0  # from the middle to the rope
CIRCLE = 27.43  # the 30 yard circle
STRIPE = 5.5  # width of one pass of the mower
TURN = 24  # degrees the pitch leans, the same as in Ground.tsx
SUN = np.radians(27)  # how high the sun is, so a shadow is about twice as long as its tree
SHADE = "#2c4520"  # the page's own colour behind the picture, the same as --shade in globals.css

# left, right, top and bottom edge in metres, then pixels per metre. .plate in globals.css has the
# same edges.
WIDE = (-270, 130, -90, 90, 8)
TALL = (-100, 100, -206, 125, 6)


def light(colour: str) -> np.ndarray:
    """A hex colour as amounts of light, which is what adds and multiplies the way paint does."""
    c = np.array([int(colour[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def screen(c: np.ndarray) -> np.ndarray:
    """The way back: amounts of light to what a screen wants."""
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def step(a: float, b: float, x: np.ndarray) -> np.ndarray:
    """0 before a, 1 after b, and a soft slope between. With a > b it runs the other way."""
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def over(under: np.ndarray, colour: np.ndarray, amount: np.ndarray) -> np.ndarray:
    """Lays a colour on the picture, as thick as `amount` says at each pixel."""
    amount = amount[..., None]
    return under * (1 - amount) + colour * amount


class Ground:
    def __init__(self, left: float, right: float, top: float, bottom: float, scale: float):
        self.left, self.top, self.scale = left, top, scale
        self.shape = (round((bottom - top) * scale), round((right - left) * scale))
        self.random = np.random.default_rng(7)
        y, x = np.mgrid[0 : self.shape[0], 0 : self.shape[1]].astype(np.float32)
        # first along the page, then across and along the pitch
        self.x, self.y = x / scale + left, y / scale + top
        turn = np.radians(TURN)
        self.across = self.x * np.cos(turn) + self.y * np.sin(turn)
        self.along = -self.x * np.sin(turn) + self.y * np.cos(turn)
        self.out = np.hypot(self.x, self.y)

    def lumps(self, metres: float) -> np.ndarray:
        """Soft random lumps about this big, from about -1 to 1. Nothing outdoors is one colour."""
        h, w = self.shape
        size = max(metres * self.scale, 0.5)
        k = max(1, int(size / 4))  # big lumps are made small and blown up, which is far quicker
        dots = self.random.standard_normal((h // k + 8, w // k + 8)).astype(np.float32)
        soft = ndimage.gaussian_filter(dots, size / k / 2)
        soft = ndimage.zoom(soft, k, order=1) if k > 1 else soft
        return soft[:h, :w] / (soft[:h, :w].std() * 2)

    def box(self, across: float, along: float, middle: float = 0, ragged=0, soft=0.05):
        """1 inside a box lying the way the pitch does, 0 outside it."""
        d = np.maximum(np.abs(self.across - middle) - across, np.abs(self.along) - along)
        return step(soft, -soft, d + ragged)

    def grass(self) -> np.ndarray:
        inside = step(0.15, -0.15, self.out - ROPE)
        wobble = self.lumps(11) * 0.16 + self.lumps(2.2) * 0.07  # nobody mows quite straight

        def mow(d: np.ndarray, seed: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
            """Up one way and down the other: which way, how each pass differs, and its edges."""
            row = (d + wobble) / STRIPE
            up = step(-0.05, 0.05, np.sin(np.pi * row) / np.pi)
            passes = np.random.default_rng(seed).uniform(-1, 1, 80)
            each = passes[np.clip(np.floor(row).astype(int) + 40, 0, 79)]
            return up, each, np.abs((row % 1) - 0.5) * 2

        up, each, edge = mow(self.across, 1)
        # last week it was mown the other way, and that still shows a little
        old_up, old_each, _ = mow(self.along, 2)
        mown = 0.80 + 0.26 * up + 0.055 * old_up + 0.035 * each + 0.02 * old_each + 0.03 * edge
        # dark enough outside the rope for small white words
        rough = 0.68 + self.lumps(14) * 0.05 + self.lumps(3) * 0.04
        shade = rough * (1 - inside) + mown * inside
        for metres, amount in ((26, 0.05), (6, 0.045), (1.7, 0.05), (0.55, 0.075), (0.24, 0.10)):
            shade = shade * (1 + self.lumps(metres) * amount)
        shade = shade[..., None]
        colour = light("#6c9240") * shade
        dry = np.clip(self.lumps(17) * 0.5 + self.lumps(4) * 0.35 + 0.05, 0, 1) * 0.30
        colour = over(colour, light("#99a457") * shade, dry)
        lush = np.clip(self.lumps(21) * 0.6 + self.lumps(6) * 0.3 - 0.05, 0, 1) * 0.25
        colour = over(colour, light("#4f7f36") * shade, lush)
        return over(colour, light("#59743a") * shade, (1 - inside) * 0.4)

    def worn(self, colour: np.ndarray) -> np.ndarray:
        """Bare patches behind each end, where the bowlers run in."""
        bare = np.zeros(self.shape)
        for side in (-1, 1):
            d = np.hypot((self.across - 0.9 * side) / 1.7, (self.along - side * 18.6) / 8.2)
            bare = np.maximum(bare, step(1.25, 0.1, d) * 0.5)
        bare = np.clip(bare * (1 + self.lumps(1.2) * 0.9 + self.lumps(0.5) * 0.7), 0, 0.75)
        return over(colour, light("#a89a62"), bare)

    def square(self, colour: np.ndarray) -> np.ndarray:
        """Strips side by side in the middle, each at its own stage of drying, one in use today."""
        ragged = self.lumps(0.7) * 0.08
        turf = (1 + self.lumps(1) * 0.05 + self.lumps(0.3) * 0.07)[..., None]
        square = self.box(15.2, 12.4, ragged=ragged, soft=0.2) * 0.8
        colour = over(colour, light("#7f9749") * turf, square)
        strips = {
            -4: ("#93994f", 0.55),
            -3: ("#aca363", 0.6),
            -2: ("#8f9a4d", 0.5),
            -1: ("#b7a86d", 0.6),
            1: ("#9a9c55", 0.55),
            2: ("#b5a56c", 0.65),
            3: ("#8a964a", 0.4),
            4: ("#a29c5c", 0.5),
        }
        for i, (tone, amount) in strips.items():
            strip = self.box(1.5, 11.2, middle=i * 3.35, ragged=ragged * 0.8, soft=0.08)
            turf = (1 + self.lumps(1.1) * 0.07 + self.lumps(0.3) * 0.08)[..., None]
            colour = over(colour, light(tone) * turf, strip * amount)
        soil = 1 + sum(self.lumps(metres) * 0.05 for metres in (2.2, 0.5, 0.22))
        for end in (-1, 1):  # where the ball bounces and the batters stand
            d = np.hypot(self.across / 1.1, (self.along - end * 8.0) / 1.7)
            soil -= step(1.2, 0.2, d) * 0.13
        pitch = self.box(1.52, 11.5, ragged=ragged * 0.25)
        return over(colour, light("#d9c593") * soil[..., None], pitch)

    def sunlight(self, trees: list, away: float, wood: np.ndarray) -> np.ndarray:
        """How much sun gets past the trees, 0 to 1. `wood` is how far out of the wood a spot is.

        A tree is a few boughs, a bough is a cloud of leaves, and every clump of leaves throws an
        oval of shade that is stretched the way the shadows fall.
        """
        random = np.random.default_rng(11)
        sun = np.ones(self.shape, np.float32)
        h, w = self.shape
        reach, stretch = 1 / np.tan(SUN), 1 / np.sin(SUN)
        cos, sin = np.cos(away), np.sin(away)
        for tree_x, tree_y, tall, wide in trees:
            for _ in range(random.integers(9, 14)):
                angle = random.uniform(0, 2 * np.pi)
                out = wide * np.sqrt(random.uniform(0, 1)) * 0.72
                up = random.uniform(0.42, 0.95)
                out *= np.sqrt(max(0.15, 1 - ((up - 0.55) / 0.5) ** 2))  # a crown is round
                x, y, z = tree_x + out * np.cos(angle), tree_y + out * np.sin(angle), tall * up
                size = wide * random.uniform(0.26, 0.42)
                for _ in range(int(26 * size)):
                    way = random.normal(size=3)
                    way *= size * random.uniform(0.55, 1.05) / np.linalg.norm(way)
                    height = max(1.5, z + way[2] * 0.8)
                    clump = random.uniform(0.28, 0.8)
                    # where its shade falls, in pixels, and how long and wide that is
                    col = (x + way[0] + height * reach * cos - self.left) * self.scale
                    row = (y + way[1] + height * reach * sin - self.top) * self.scale
                    long, short = clump * stretch * 0.8 * self.scale, clump * self.scale
                    m = int(long) + 2
                    rows = slice(max(0, int(row) - m), min(h, int(row) + m + 1))
                    cols = slice(max(0, int(col) - m), min(w, int(col) + m + 1))
                    if rows.start >= rows.stop or cols.start >= cols.stop:
                        continue
                    gy, gx = np.ogrid[rows, cols]
                    along = (gx - col) * cos + (gy - row) * sin
                    aside = -(gx - col) * sin + (gy - row) * cos
                    d = np.sqrt((along / long) ** 2 + (aside / short) ** 2)
                    soft = 0.10 + 0.01 * height  # the higher the leaf, the softer its shade
                    sun[rows, cols] *= 1 - 0.62 * np.clip((1 + soft - d) / (2 * soft), 0, 1)
        sun = ndimage.gaussian_filter(sun, 0.055 * self.scale)
        return sun * step(-1.5, 2.5, wood + self.lumps(6) * 2 + self.lumps(1.5) * 1.4)

    def lines(self) -> np.ndarray:
        """The creases, and the white discs that mark the 30 yard circle."""
        white = np.zeros(self.shape)
        width = max(0.09, 0.7 / self.scale)  # never thinner than a screen can show
        across, along = np.abs(self.across), np.abs(self.along)

        def line(d: np.ndarray) -> np.ndarray:
            return step(width, width * 0.35, np.abs(d))

        white = np.maximum(white, line(along - 8.84) * (across < 1.83))
        white = np.maximum(white, line(along - 10.06) * (across < 1.32))
        white = np.maximum(white, line(across - 1.32) * (along > 8.84) * (along < 11.3))

        size = max(0.32, 1.4 / self.scale)
        discs = [(x, y) for x in (-CIRCLE, CIRCLE) for y in np.arange(-6.7, 7, 4.5)]
        for angle in np.radians(np.arange(0, 180, 9.5)):
            x, y = CIRCLE * np.cos(angle), 10.06 + CIRCLE * np.sin(angle)
            discs += [(x, y), (x, -y)]
        for x, y in discs:
            d = np.hypot(self.across - x, self.along - y)
            white = np.maximum(white, step(size * 1.15, size * 0.7, d))
        return white

    def draw(self, trees: list, away: float, wood: np.ndarray) -> Image.Image:
        """`away` is which way the shadows fall, in degrees clockwise from the right."""
        away = np.radians(away)
        colour = self.square(self.worn(self.grass()))
        sun = self.sunlight(trees, away, wood)

        # the rope is a ring of cushions, end to end, with a small shadow of its own
        thick = 0.38
        cast = np.hypot(self.x - 0.9 * np.cos(away), self.y - 0.9 * np.sin(away))
        sun = sun * (1 - 0.8 * step(thick * 1.6, thick * 0.3, np.abs(cast - ROPE)))
        round_it = np.arctan2(self.y, self.x) % (2 * np.pi) * ROPE
        joins = 1 - 0.5 * step(0.14, 0.04, np.abs(round_it % 3 - 1.5))
        rope = step(thick * 1.1, thick * 0.75, np.abs(self.out - ROPE)) * joins

        sun = sun[..., None]
        colour *= sun + (1 - sun) * np.array([0.27, 0.345, 0.40])  # shade is lit by the blue sky
        paint = light("#f6f4ea") * (sun + (1 - sun) * np.array([0.48, 0.55, 0.62]))
        colour = over(colour, paint, np.maximum(self.lines() * 0.92, rope))
        colour = colour * np.array([1.06, 1.0, 0.88])  # evening
        # deep in the wood it becomes the colour of the page, so a big screen shows no edge
        colour = over(colour, light(SHADE), step(-60, -165, wood))
        return Image.fromarray((screen(colour) * 255).astype("uint8"))


def draw_wide() -> Image.Image:
    """For wide screens: trees along the left, where the score goes."""
    ground = Ground(*WIDE)
    random = np.random.default_rng(3)
    trees = [
        (-88, -58, 15, 8.2),
        (-84, -22, 17, 9),
        (-92, 6, 13, 7),
        (-82, 38, 16, 8.6),
        (-90, 66, 14, 7.5),
    ]

    def row(x: float, spread: float, ys: np.ndarray, tall: tuple, wide: tuple) -> None:
        for y in ys:
            at = (x + random.uniform(-spread, spread), y + random.uniform(-2.5, 2.5))
            trees.append((*at, random.uniform(*tall), random.uniform(*wide)))

    row(-96, 5, np.arange(-108, 108, 11.5), (9.5, 15), (5, 7.6))
    row(-111, 4, np.arange(-110, 110, 10), (14, 18), (6, 8))
    return ground.draw(trees, away=14, wood=ground.x + 85)


def draw_tall() -> Image.Image:
    """For phones: trees along the top."""
    ground = Ground(*TALL)
    random = np.random.default_rng(5)
    away, trees = 62, []

    def plant(x: float, end: float, tall: float, wide: float) -> None:
        """A tree whose shadow ends around y = end."""
        shadow = tall / np.tan(SUN)
        dx, dy = shadow * np.cos(np.radians(away)), shadow * np.sin(np.radians(away))
        trees.append((x - dx * 0.75, end - dy * 0.75 - wide * 0.6, tall, wide))

    def row(xs: np.ndarray, spread: float, end: tuple, tall: tuple, wide: tuple) -> None:
        for x in xs:
            at = (x + random.uniform(-spread, spread), random.uniform(*end))
            plant(*at, random.uniform(*tall), random.uniform(*wide))

    row(np.arange(-110, 111, 15.5), 4, (-68, -52), (12, 17), (7, 9.5))
    row(np.arange(-115, 116, 9), 3, (-76, -70), (11, 16), (6, 8.5))
    # the shade reaches almost to the rope, because the words end just above it
    return ground.draw(trees, away=away, wood=ground.y + 72)


def draw_shade(scale: int = 24) -> Image.Image:
    """Mown grass with no sun on it, for cards. A page can lay it like tiles, and no seam shows."""
    turn, pair = np.radians(TURN), 2 * STRIPE
    # a whole number of stripes fits across and down, so what runs off one edge is at the other
    wide, tall = round(2 * pair / np.cos(turn) * scale), round(pair / np.sin(turn) * scale)
    y, x = np.mgrid[0:tall, 0:wide]
    random = np.random.default_rng(9)

    def lumps(metres: float) -> np.ndarray:
        dots = random.standard_normal((tall, wide))
        soft = ndimage.gaussian_filter(dots, metres * scale / 2, mode="wrap")
        return soft / soft.std()

    row = 2 * x / wide + y / tall + lumps(3) * 0.008
    grass = 0.91 + 0.18 * step(-0.06, 0.06, np.sin(2 * np.pi * row))
    for metres, amount in ((4, 0.025), (0.35, 0.03), (0.07, 0.07)):
        grass = grass * (1 + lumps(metres) * amount)
    return Image.fromarray((screen(light(SHADE) * grass[..., None]) * 255).astype("uint8"))


def paint_mask(size: int = 320) -> Image.Image:
    """What the painted words are cut out with: blades of grass stand up through the paint."""
    random = np.random.default_rng(5)

    def lumps(tall: float, wide: float) -> np.ndarray:
        soft = ndimage.gaussian_filter(
            random.standard_normal((size, size)), (tall, wide), mode="wrap"
        )
        return soft / soft.std()

    blades = lumps(0.9, 0.55) * 0.7 + lumps(0.55, 0.55) * 0.6
    thin = lumps(24, 20) * 0.30 + lumps(7, 6) * 0.22
    holes = np.clip((blades + thin - 1.35) / 0.9, 0, 1)
    solid = np.clip(1 - holes * 0.8 - np.clip(thin, 0, 1) * 0.05, 0, 1)
    mask = np.full((size, size, 4), 255, "uint8")
    mask[..., 3] = solid * 255
    return Image.fromarray(mask)


def save(picture: Image.Image, name: str, **options: int) -> None:
    path = OUT / f"{name}.webp"
    picture.save(path, method=6, **options)
    print(f"{path.name:11} {picture.width}x{picture.height} {path.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    save(draw_wide(), "wide", quality=60)
    save(draw_tall(), "tall", quality=62)
    save(draw_shade(), "shade", quality=80)
    save(paint_mask(), "paint", quality=40, alpha_quality=55)
