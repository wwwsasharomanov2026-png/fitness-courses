#!/usr/bin/env python3
"""Generate optimized WebP images and responsive homepage hero variants."""
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
WEBP_QUALITY = 82

# Keep the current site mapping: the hero uses the 3F... portrait in assets/,
# while IMG_0042 is the trainer portrait in the About section.
IMAGES = (
    (
        "Homepage hero portrait",
        ROOT / "assets" / "3F1897C3-EDB1-4762-A595-9F7E46CA180E.png",
        ROOT / "assets" / "3F1897C3-EDB1-4762-A595-9F7E46CA180E.webp",
        (768, 1152),
    ),
    (
        "Trainer portrait",
        ROOT / "IMG_0042.png",
        ROOT / "IMG_0042.webp",
        (),
    ),
)


def variant_path(output: Path, width: int) -> Path:
    return output.with_name(f"{output.stem}-{width}{output.suffix}")


def optimize(label: str, source: Path, output: Path, width: int | None = None) -> None:
    if not source.is_file():
        raise SystemExit(f"{label} source image is missing: {source}")

    with Image.open(source) as opened:
        image = ImageOps.exif_transpose(opened)

    if width is not None:
        if width >= image.width:
            raise SystemExit(
                f"{label} variant width {width}px would upscale a {image.width}px source."
            )
        height = round(image.height * width / image.width)
        image = image.resize((width, height), Image.Resampling.LANCZOS)

    has_alpha = "A" in image.getbands()
    image = image.convert("RGBA" if has_alpha else "RGB")
    image.save(output, format="WEBP", quality=WEBP_QUALITY, method=6)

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
        f"({100 * (1 - output_size / source_size):.1f}% smaller, "
        f"{image.width}x{image.height})."
    )


def main() -> None:
    for label, source, output, widths in IMAGES:
        optimize(label, source, output)
        for width in widths:
            variant = variant_path(output, width)
            optimize(f"{label} ({width}w variant)", source, variant, width)
            if variant.stat().st_size >= output.stat().st_size:
                variant.unlink(missing_ok=True)
                raise SystemExit(
                    f"{label} {width}w variant is not smaller than the full-size WebP."
                )


if __name__ == "__main__":
    main()
