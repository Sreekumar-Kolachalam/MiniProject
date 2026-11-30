"""Draw the StudyPilot app icons from the logo shapes (change request #6).

The mark: an open book with a rising dotted path, white on black, no letters.
Run from apps/web:  ../../services/ai/.venv/bin/python scripts/make_icons.py
Writes app/icon.svg, app/favicon.ico, app/apple-icon.png and public/icons/*.png.
"""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
TILE = 120  # design grid
RADIUS = 26
DY = 7  # nudges the mark down so it sits optically centred in the tile
LEFT_PAGE = [(24, 56), (57, 64), (57, 94), (24, 86)]
RIGHT_PAGE = [(63, 64), (96, 56), (96, 86), (63, 94)]
DOTS = [(66, 44, 3.5), (78, 32, 4.5), (92, 18, 6)]
BLACK, WHITE = (0, 0, 0, 255), (255, 255, 255, 255)
SS = 8  # supersampling for smooth edges


def svg() -> str:
    def pts(poly: list[tuple[int, int]]) -> str:
        return " ".join(f"{x},{y + DY}" for x, y in poly)

    dots = "".join(f'<circle cx="{x}" cy="{y + DY}" r="{r}" fill="#fff"/>' for x, y, r in DOTS)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {TILE} {TILE}">'
        f'<rect width="{TILE}" height="{TILE}" rx="{RADIUS}" fill="#000"/>'
        f'<polygon points="{pts(LEFT_PAGE)}" fill="#fff"/>'
        f'<polygon points="{pts(RIGHT_PAGE)}" fill="#fff"/>{dots}</svg>\n'
    )


def draw(size: int, rounded: bool, scale: float = 1.0) -> Image.Image:
    """The mark on a black tile. `scale` < 1 shrinks the mark (maskable safe zone)."""
    big = size * SS
    unit = big / TILE
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=RADIUS * unit, fill=BLACK)
    else:
        d.rectangle([0, 0, big, big], fill=BLACK)

    def at(x: float, y: float) -> tuple[float, float]:
        cx = cy = TILE / 2
        return ((cx + (x - cx) * scale) * unit, (cy + (y + DY - cy) * scale) * unit)

    for poly in (LEFT_PAGE, RIGHT_PAGE):
        d.polygon([at(x, y) for x, y in poly], fill=WHITE)
    for x, y, r in DOTS:
        px, py = at(x, y)
        rr = r * scale * unit
        d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=WHITE)
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    (ROOT / "app" / "icon.svg").write_text(svg())
    icons = ROOT / "public" / "icons"
    icons.mkdir(parents=True, exist_ok=True)
    draw(192, rounded=True).save(icons / "icon-192.png")
    draw(512, rounded=True).save(icons / "icon-512.png")
    draw(512, rounded=False, scale=0.72).save(icons / "icon-maskable-512.png")
    draw(180, rounded=False).save(ROOT / "app" / "apple-icon.png")  # iOS rounds it itself
    draw(256, rounded=True).save(ROOT / "app" / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])


if __name__ == "__main__":
    main()
