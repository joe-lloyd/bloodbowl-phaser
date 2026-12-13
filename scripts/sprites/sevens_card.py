import sys
from pathlib import Path

from PIL import Image, ImageChops

REPO = Path(__file__).resolve().parents[2]
GROUNDS = REPO / "public" / "stadium" / "grounds"
STADIUM = REPO / "public" / "stadium" / "bloodbowl"
KITS = {"home": "#2877dc", "away": "#d52c43"}
SHOTS = {"card.webp": ((1280, 720), 82), "preview.webp": ((480, 270), 88)}


def tinted(ground):
    image = Image.open(ground / "base.webp").convert("RGB")
    for layer, colour in KITS.items():
        kit = Image.open(ground / f"{layer}.webp")
        paint = ImageChops.multiply(kit.convert("RGB"), Image.new("RGB", image.size, colour))
        image.paste(paint, mask=kit.getchannel("A"))
    return image


def widescreen(image):
    width, height = image.size
    scale = min(width / 16, height / 9)
    left, top = (width - 16 * scale) / 2, (height - 9 * scale) / 2
    return image.crop((round(left), round(top), round(width - left), round(height - top)))


if __name__ == "__main__":
    ground = sys.argv[1] if len(sys.argv) > 1 else "fair"
    frame = widescreen(tinted(GROUNDS / ground))
    for name, (size, quality) in SHOTS.items():
        frame.resize(size, Image.Resampling.LANCZOS).save(STADIUM / name, quality=quality, method=6)
        print(STADIUM.relative_to(REPO) / name, (STADIUM / name).stat().st_size)
