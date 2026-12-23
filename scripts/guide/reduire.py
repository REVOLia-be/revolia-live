# Allège les captures (largeur 1800, 256 couleurs) et les range dans docs/guide-formateur/captures. Besoin : Pillow.
# Usage : python3 scripts/guide/reduire.py /tmp/guide-captures
import sys
from pathlib import Path

from PIL import Image

destination = Path(__file__).resolve().parents[2] / "docs/guide-formateur/captures"
for source in sorted(Path(sys.argv[1]).glob("*.png")):
    image = Image.open(source).convert("RGB")
    if image.width > 1800:
        image = image.resize((1800, image.height * 1800 // image.width), Image.LANCZOS)
    image.quantize(256, dither=Image.Dither.NONE).save(destination / source.name)
