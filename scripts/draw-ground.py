# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow"]
# ///
"""Draws the cricket ground behind the score: uv run scripts/draw-ground.py

Everything is worked out from the size of a real ground, in metres, so the picture is ours and the
page knows exactly where each shot landed on it. The seeds are fixed: the same ground every time.
"""

from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

OUT = Path(__file__).parent.parent / "apps/web/public/ground"

ROPE = 66.0  # metres from the middle to the rope
CIRCLE = 27.43  # the 30 yard circle
STRIPE = 5.4  # width of one pass of the mower
TURN = 24  # degrees the pitch leans, the same as in Ground.tsx

# width, height, middle of the ground (x, y), pixels per metre: .plate in globals.css has the same.
# Then the trees: single crowns (x, y, size), and a wall of shade given as points (y, x) in metres.
PICTURES = {
    "wide": (
        (1920, 900, 1330, 470, 7.6),
        [
            (-84, -58, 15),
            (-70, -34, 13),
            (-80, -10, 14),
            (-66, 12, 12),
            (-78, 34, 15),
            (-64, 56, 13),
            (-58, -66, 11),
        ],
        [(-70, -88), (-40, -96), (-15, -88), (8, -92), (32, -86), (60, -84)],
        8,
    ),
    "mid": (
        (1400, 1000, 960, 560, 6.6),
        [
            (-46, -74, 15),
            (-56, -46, 14),
            (-64, -20, 13),
            (-68, 8, 14),
            (-74, 36, 14),
            (-20, -86, 13),
            (8, -92, 11),
        ],
        [(-90, -30), (-70, -54), (-40, -72), (-15, -80), (10, -84), (40, -90), (70, -92)],
        15,
    ),
    "tall": (
        (860, 1190, 480, 1036, 5.68),
        [
            (-66, -50, 13),
            (-46, -64, 14),
            (-20, -68, 13),
            (8, -72, 13),
            (34, -68, 12),
            (58, -62, 12),
            (-80, -30, 12),
            (-86, -6, 10),
        ],
        [
            (-190, 80),
            (-92, 80),
            (-86, 60),
            (-80, 30),
            (-74, -14),
            (-66, -48),
            (-50, -72),
            (-30, -90),
            (0, -98),
            (40, -104),
        ],
        15,
    ),
}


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
    def __init__(self, width: int, height: int, cx: float, cy: float, scale: float):
        self.shape, self.scale = (height, width), scale
        self.random = np.random.default_rng(7)
        y, x = np.mgrid[0:height, 0:width].astype(np.float32)
        # metres from the middle, first along the page, then across and along the pitch
        self.x, self.y = (x - cx) / scale, (y - cy) / scale
        turn = np.radians(TURN)
        self.across = self.x * np.cos(turn) + self.y * np.sin(turn)
        self.along = -self.x * np.sin(turn) + self.y * np.cos(turn)
        self.out = np.hypot(self.x, self.y)

    def lumps(self, metres: float, squash: tuple[float, float] = (1, 1)) -> np.ndarray:
        """Soft random lumps about this big, from about -1 to 1. Nothing outdoors is one colour."""
        h, w = self.shape
        size = max(metres * self.scale, 0.5)
        k = max(1, int(size / 4))  # big lumps are made small and blown up, which is far quicker
        blur = (size / k / 2 * squash[0], size / k / 2 * squash[1])
        dots = self.random.standard_normal((h // k + 8, w // k + 8)).astype(np.float32)
        soft = ndimage.gaussian_filter(dots, blur)
        soft = ndimage.zoom(soft, k, order=1) if k > 1 else soft
        return soft[:h, :w] / (soft[:h, :w].std() * 2)

    def box(self, across: float, along: float, middle: float = 0, ragged=0, soft=0.05):
        """1 inside a box lying the way the pitch does, 0 outside it."""
        d = np.maximum(np.abs(self.across - middle) - across, np.abs(self.along) - along)
        return step(soft, -soft, d + ragged)

    def grass(self) -> np.ndarray:
        inside = step(0.15, -0.15, self.out - ROPE)
        # the mower goes up and down, and never quite straight
        wobble = self.lumps(9) * 0.22 + self.lumps(1.6) * 0.10
        row = (self.across + wobble) / STRIPE
        up = step(-0.07, 0.07, np.sin(np.pi * row) / np.pi)
        each = self.random.uniform(-0.05, 0.05, 60)[np.clip(np.floor(row).astype(int) + 30, 0, 59)]
        mown = 0.82 + 0.25 * up + each * 0.8
        rough = 0.80 + self.lumps(14) * 0.05
        shade = rough * (1 - inside) + mown * inside
        uneven = sum(
            self.lumps(m) * a for m, a in ((22, 0.06), (5, 0.045), (1.3, 0.05), (0.35, 0.08))
        )
        shade = (shade * (1 + uneven))[..., None]
        colour = light("#668a3e") * shade
        dry = np.clip(self.lumps(17) * 0.5 + self.lumps(4) * 0.35 + 0.10, 0, 1) * 0.30
        colour = over(colour, light("#8f9a52") * shade, dry)
        return over(colour, light("#5b7638") * shade, (1 - inside) * 0.35)

    def worn(self, colour: np.ndarray) -> np.ndarray:
        """Bare patches behind each end, where the bowlers run in."""
        bare = np.zeros(self.shape)
        for side in (-1, 1):
            d = np.hypot((self.across - 0.9 * side) / 2.0, (self.along - side * 19) / 8.5)
            bare = np.maximum(bare, step(1.25, 0.1, d) * 0.55)
        bare = np.clip(bare * (1 + self.lumps(1.2) * 0.9 + self.lumps(3) * 0.4), 0, 0.8)
        return over(colour, light("#a1935c"), bare)

    def square(self, colour: np.ndarray) -> np.ndarray:
        """Strips side by side in the middle, each at its own stage of drying, one in use today."""
        ragged = self.lumps(0.7) * 0.10
        turf = (1 + self.lumps(1) * 0.05 + self.lumps(0.3) * 0.05)[..., None]
        colour = over(
            colour, light("#7c9446") * turf, self.box(15.2, 12.6, ragged=ragged, soft=0.2) * 0.75
        )
        strips = {
            -4: ("#93994f", 0.55),
            -3: ("#a89e60", 0.6),
            -2: ("#8f9a4d", 0.5),
            -1: ("#b3a469", 0.55),
            1: ("#9a9c55", 0.55),
            2: ("#b0a168", 0.62),
            3: ("#8a964a", 0.4),
            4: ("#a29c5c", 0.5),
        }
        for i, (tone, amount) in strips.items():
            strip = self.box(1.5, 11.3, middle=i * 3.35, ragged=ragged * 0.8, soft=0.08)
            turf = (1 + self.lumps(1.1) * 0.07 + self.lumps(0.3) * 0.06)[..., None]
            colour = over(colour, light(tone) * turf, strip * amount)
        soil = 1 + sum(self.lumps(m) * 0.05 for m in (2.2, 0.5, 0.22))
        for end in (-1, 1):
            soil -= (
                step(1.2, 0.2, np.hypot(self.across / 1.1, (self.along - end * 8.3) / 1.6)) * 0.10
            )
        pitch = self.box(1.52, 11.6, ragged=ragged * 0.3)
        return over(colour, light("#d2bf8d") * soil[..., None], pitch)

    def sunlight(self, crowns: list, wall: list, seed: int) -> np.ndarray:
        """1 where the sun gets through and 0 in the shade of the trees."""
        random = np.random.default_rng(seed)
        # metres outside the shade: from the wall of trees, then from every branch of every crown
        ys, xs = zip(*wall)
        d = (self.x - np.interp(self.y, ys, xs)).astype(np.float32)
        for x, y, size in crowns:
            for _ in range(9):
                angle = random.uniform(0, 2 * np.pi)
                reach = size * np.sqrt(random.uniform(0, 0.6))
                bx, by = x + reach * np.cos(angle) * 1.25, y + reach * np.sin(angle)
                branch = size * random.uniform(0.28, 0.55)
                d = np.minimum(d, np.hypot((self.x - bx) / 1.2, self.y - by) - branch)
        smear = (0.7, 1.5)  # a low sun drags the shade of a leaf sideways
        big, mid, small = (self.lumps(m, smear) for m in (5, 1.7, 0.75))
        thick = step(-0.9, 1.1, d + big * 1.3 + mid * 1.1 + small * 0.5)
        twigs = step(-0.7, 0.9, d - 1.6 + big * 1.6 + mid * 2.2 + small * 1.3)
        gaps = step(0.95, 1.45, mid + small * 0.6) * step(-7, -0.5, d)
        sun = 0.45 * thick + 0.55 * twigs
        return np.clip(sun + (1 - sun) * gaps * 0.5, 0, 1)

    def lines(self) -> np.ndarray:
        """The creases, and the white discs that mark the 30 yard circle."""
        white = np.zeros(self.shape)
        width = max(0.10, 0.75 / self.scale)  # never thinner than a screen can show
        across, along = np.abs(self.across), np.abs(self.along)

        def line(d: np.ndarray) -> np.ndarray:
            return step(width, width * 0.35, np.abs(d))

        white = np.maximum(white, line(along - 8.84) * (across < 1.83))
        white = np.maximum(white, line(along - 10.06) * (across < 1.32))
        white = np.maximum(white, line(across - 1.32) * (along > 8.84) * (along < 11.3))

        size = max(0.34, 1.5 / self.scale)
        discs = [(x, y) for x in (-CIRCLE, CIRCLE) for y in np.arange(-6.7, 7, 4.5)]
        for angle in np.radians(np.arange(0, 180, 9.5)):
            x, y = CIRCLE * np.cos(angle), 10.06 + CIRCLE * np.sin(angle)
            discs += [(x, y), (x, -y)]
        for x, y in discs:
            d = np.hypot(self.across - x, self.along - y)
            white = np.maximum(white, step(size * 1.15, size * 0.7, d))
        return white

    def draw(self, crowns: list, wall: list, seed: int) -> Image.Image:
        colour = self.square(self.worn(self.grass()))
        sun = self.sunlight(crowns, wall, seed)[..., None]
        colour *= sun + (1 - sun) * np.array([0.30, 0.37, 0.42])  # shade is lit by the blue sky

        # the rope is a ring of cushions, end to end, with a small shadow of its own
        thick = 0.42
        shadow = np.abs(np.hypot(self.x - 0.55, self.y - 0.55) - ROPE)
        colour *= 1 - 0.45 * step(thick * 1.5, thick * 0.4, shadow)[..., None] * sun
        round_it = np.arctan2(self.y, self.x) % (2 * np.pi) * ROPE
        joins = 1 - 0.55 * step(0.16, 0.05, np.abs(round_it % 3 - 1.5))
        rope = step(thick * 1.1, thick * 0.75, np.abs(self.out - ROPE)) * joins

        paint = light("#f3f2e6") * (sun + (1 - sun) * np.array([0.50, 0.56, 0.62]))
        colour = over(colour, paint, np.maximum(self.lines() * 0.92, rope))
        colour = colour * np.array([1.05, 1.0, 0.90])  # evening
        return Image.fromarray((screen(colour) * 255).astype("uint8"))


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
    for name, (size, crowns, wall, seed) in PICTURES.items():
        picture = Ground(*size).draw(crowns, wall, seed)
        save(picture, name, quality=78)
        if name == "wide":  # a piece with nothing but shade in it, for the predict card
            save(picture.crop((0, 60, 560, 480)), "shade", quality=70)
    save(paint_mask(), "paint", quality=40, alpha_quality=55)
