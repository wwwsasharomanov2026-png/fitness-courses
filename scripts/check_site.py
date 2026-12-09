#!/usr/bin/env python3
"""Dependency-free smoke checks for the static fitness site."""
from __future__ import annotations

import re
import shutil
import subprocess
import sys
import tempfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
SKIP_SCRIPT_TYPES = {"application/json", "application/ld+json", "importmap"}


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.ids: set[str] = set()
        self.duplicate_ids: set[str] = set()
        self.images_without_alt: int = 0
        self.references: list[str] = []
        self.inline_scripts: list[str] = []
        self._in_inline_script = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        if values.get("id"):
            element_id = values["id"] or ""
            if element_id in self.ids:
                self.duplicate_ids.add(element_id)
            self.ids.add(element_id)
        if tag.lower() == "img":
            decorative = values.get("role") == "presentation" or values.get("aria-hidden") == "true"
            if not decorative and not (values.get("alt") or "").strip():
                self.images_without_alt += 1
        for key in ("href", "src"):
            value = values.get(key)
            if value:
                self.references.append(value)
        if tag.lower() == "script":
            script_type = (values.get("type") or "").lower()
            self._in_inline_script = not values.get("src") and script_type not in SKIP_SCRIPT_TYPES
            if self._in_inline_script:
                self.inline_scripts.append("")

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "script":
            self._in_inline_script = False

    def handle_data(self, data: str) -> None:
        if self._in_inline_script and self.inline_scripts:
            self.inline_scripts[-1] += data


def fail(message: str) -> None:
    print(f"ERROR: {message}")
    global failures
    failures += 1


failures = 0
pages = sorted(ROOT.rglob("*.html"))
if not pages:
    fail("No HTML pages found.")

parsed: dict[Path, PageParser] = {}
for page in pages:
    parser = PageParser()
    try:
        parser.feed(page.read_text(encoding="utf-8"))
        parser.close()
    except Exception as exc:
        fail(f"{page.relative_to(ROOT)}: HTML parsing failed: {exc}")
        continue
    parsed[page] = parser
    relative_page = page.relative_to(ROOT)
    for element_id in sorted(parser.duplicate_ids):
        fail(f"{relative_page}: duplicate HTML id: {element_id}")
    if parser.images_without_alt:
        fail(f"{relative_page}: {parser.images_without_alt} image(s) missing descriptive alt text.")

for page, parser in parsed.items():
    for raw in parser.references:
        value = raw.strip()
        if not value:
            continue
        parts = urlsplit(value)
        if parts.scheme or parts.netloc:
            continue
        target_path = unquote(parts.path)
        if not target_path:
            target = page
        elif target_path.startswith("/"):
            target = ROOT / target_path.lstrip("/")
        else:
            target = page.parent / target_path
        target = target.resolve()
        try:
            target.relative_to(ROOT.resolve())
        except ValueError:
            fail(f"{page.relative_to(ROOT)}: local reference escapes site root: {value}")
            continue
        if target.is_dir():
            target = target / "index.html"
        if not target.exists():
            fail(f"{page.relative_to(ROOT)}: missing local target: {value}")
            continue
        if parts.fragment and target.suffix.lower() in {".html", ".htm"} and target in parsed:
            fragment = unquote(parts.fragment)
            if fragment and fragment not in parsed[target].ids:
                fail(f"{page.relative_to(ROOT)}: target {value} has no anchor #{fragment}")

node = shutil.which("node")
if not node:
    fail("Node.js is required for inline JavaScript syntax checks.")
else:
    with tempfile.TemporaryDirectory(prefix="form-inline-js-") as tmp:
        for page, parser in parsed.items():
            for index, source in enumerate(parser.inline_scripts, start=1):
                if not source.strip():
                    continue
                temp_file = Path(tmp) / f"inline-{index}.js"
                temp_file.write_text(source, encoding="utf-8")
                result = subprocess.run(
                    [node, "--check", str(temp_file)],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                if result.returncode:
                    details = (result.stderr or result.stdout).strip()
                    fail(f"{page.relative_to(ROOT)} inline script #{index}: {details}")

public_files = [ROOT / "index.html", ROOT / "script.js"]
secret_patterns = [
    re.compile(r"sb_secret_[A-Za-z0-9_-]+"),
    re.compile(r"SUPABASE_SERVICE_ROLE_KEY"),
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
]
for path in public_files:
    if not path.exists():
        continue
    source = path.read_text(encoding="utf-8")
    for pattern in secret_patterns:
        if pattern.search(source):
            fail(f"{path.relative_to(ROOT)} contains a server-secret pattern ({pattern.pattern}).")

if failures:
    print(f"\nSite checks failed: {failures} issue(s).")
    sys.exit(1)

print(f"Site checks passed: {len(parsed)} HTML pages, local links, inline JavaScript syntax, and public-secret scan.")
