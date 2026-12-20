#!/usr/bin/env python3
"""Generate smaller WebP copies for the homepage hero and trainer portrait."""
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
IMAGES = (
    (
        "Homepage hero portrait",
        ROOT / "assets" / "3F1897C3-EDB1-4762-A595-9F7E46CA180E.png",
        ROOT / "assets" / "3F1897C3-EDB1-4762-A595-9F7E46CA180E.webp",
    ),
    (
        "Trainer portrait",
        ROOT / "IMG_0042.png",
        ROOT / "IMG_0042.webp",
    ),
)


def optimize(label: str, source: Path, output: Path) -> None:
    if not source.is_file():
        raise SystemExit(f"{label} source image is missing: {source}")

    with Image.open(source) as opened:
        image = ImageOps.exif_transpose(opened)
        has_alpha = "A" in image.getbands()
        image = image.convert("RGBA" if has_alpha else "RGB")
        image.save(output, format="WEBP", quality=82, method=6)

    source_size = source.stat().st_size
    output_size = output.stat().st_size
    if output_size >= source_size:
        output.unlink(missing_ok=True)
        raise SystemExit(
            f"{label} WebP ({output_size} bytes) is not smaller than source "
            f"({source_size} bytes); refusing a larger replacement."
        )

    print(
        f"{label} optimized: {source_size:,} -> {output_size:,} bytes "
        f"({100 * (1 - output_size / source_size):.1f}% smaller)."
    )


def main() -> None:
    for label, source, output in IMAGES:
        optimize(label, source, output)


if __name__ == "__main__":
    main()
