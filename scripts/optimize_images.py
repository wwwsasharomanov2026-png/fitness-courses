#!/usr/bin/env python3
"""Generate a lightweight WebP delivery copy of the current trainer portrait.

The original PNG is intentionally retained as the fallback and source of truth.
"""
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets" / "3F1897C3-EDB1-4762-A595-9F7E46CA180E.png"
OUTPUT = ROOT / "assets" / "3F1897C3-EDB1-4762-A595-9F7E46CA180E.webp"


def main() -> None:
    if not SOURCE.is_file():
        raise SystemExit(f"Trainer source image is missing: {SOURCE}")

    with Image.open(SOURCE) as opened:
        image = ImageOps.exif_transpose(opened)
        has_alpha = "A" in image.getbands()
        image = image.convert("RGBA" if has_alpha else "RGB")
        image.save(OUTPUT, format="WEBP", quality=82, method=6)

    source_size = SOURCE.stat().st_size
    output_size = OUTPUT.stat().st_size
    if output_size >= source_size:
        OUTPUT.unlink(missing_ok=True)
        raise SystemExit(
            f"WebP output ({output_size} bytes) is not smaller than PNG "
            f"({source_size} bytes); refusing a larger replacement."
        )

    print(
        f"Trainer image optimized: {source_size:,} -> {output_size:,} bytes "
        f"({100 * (1 - output_size / source_size):.1f}% smaller)."
    )


if __name__ == "__main__":
    main()
