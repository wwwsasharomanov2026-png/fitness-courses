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


def extract_js_object_entries(source: str, marker: str) -> dict[str, str]:
    """Read top-level key/value entries from a simple JavaScript object literal."""
    marker_at = source.find(marker)
    if marker_at < 0:
        fail(f"Exercise catalog: missing JavaScript declaration: {marker}")
        return {}
    opening = source.find("{", marker_at + len(marker))
    if opening < 0:
        fail(f"Exercise catalog: no object literal after {marker}")
        return {}

    entries: dict[str, str] = {}
    segment = ""
    curly = 1
    square = 0
    paren = 0
    quote: str | None = None
    escaped = False
    line_comment = False
    block_comment = False

    def save_segment(value: str) -> None:
        match = re.match(
            r"""^\s*(?:([A-Za-z_$][\w$]*)|(["'])(.*?)\2)\s*:\s*(.*)$""",
            value,
            re.DOTALL,
        )
        if match:
            key = match.group(1) or match.group(3)
            entries[key] = match.group(4)

    index = opening + 1
    while index < len(source):
        char = source[index]
        next_char = source[index + 1] if index + 1 < len(source) else ""

        if line_comment:
            if char == "\n":
                line_comment = False
            index += 1
            continue
        if block_comment:
            if char == "*" and next_char == "/":
                block_comment = False
                index += 2
                continue
            index += 1
            continue
        if quote:
            segment += char
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == quote:
                quote = None
            index += 1
            continue
        if char == "/" and next_char == "/":
            line_comment = True
            index += 2
            continue
        if char == "/" and next_char == "*":
            block_comment = True
            index += 2
            continue
        if char in ("'", '"') or ord(char) == 96:
            quote = char
            segment += char
        elif char == "{":
            curly += 1
            segment += char
        elif char == "}":
            curly -= 1
            if curly == 0:
                save_segment(segment)
                return entries
            segment += char
        elif char == "[":
            square += 1
            segment += char
        elif char == "]":
            square -= 1
            segment += char
        elif char == "(":
            paren += 1
            segment += char
        elif char == ")":
            paren -= 1
            segment += char
        elif char == "," and curly == 1 and square == 0 and paren == 0:
            save_segment(segment)
            segment = ""
        else:
            segment += char
        index += 1

    fail(f"Exercise catalog: unterminated object literal after {marker}")
    return entries


def merged_js_object(source: str, name: str) -> dict[str, str]:
    result: dict[str, str] = {}
    markers = [f"const {name}=", f"Object.assign({name},"]
    for marker in markers:
        if marker in source:
            result.update(extract_js_object_entries(source, marker))
    return result


def check_exercise_catalog() -> None:
    page = ROOT / "index.html"
    catalog_path = ROOT / "exercise-catalog.js"
    if not page.exists():
        fail("Exercise catalog: index.html is missing.")
        return
    if not catalog_path.exists():
        fail("Exercise catalog: exercise-catalog.js is missing.")
        return

    page_source = page.read_text(encoding="utf-8")
    source = catalog_path.read_text(encoding="utf-8")

    guides = merged_js_object(source, "exerciseGuides")
    if not guides:
        fail("Exercise catalog: no exercise guide records were found in exercise-catalog.js.")
        return

    required_maps = (
        "exerciseMuscles",
        "exerciseStart",
        "exerciseErrors",
        "exercisePhotoSets",
    )
    for map_name in required_maps:
        records = merged_js_object(source, map_name)
        missing = sorted(set(guides) - set(records))
        extra = sorted(set(records) - set(guides))
        if missing:
            fail(f"Exercise catalog: {map_name} is missing: {', '.join(missing)}")
        if extra:
            fail(f"Exercise catalog: {map_name} contains unknown IDs: {', '.join(extra)}")

    muscles = merged_js_object(source, "exerciseMuscles")
    allowed_muscles = {"legs", "chest", "back", "shoulders", "core", "cardio"}
    for key, value in muscles.items():
        match = re.match(r"""^\s*(['"])(.*?)\1""", value, re.DOTALL)
        if not match or match.group(2) not in allowed_muscles:
            fail(f"Exercise catalog: invalid muscle group for {key}.")

    aliases = {}
    aliases.update(extract_js_object_entries(source, "const exerciseGuideAliases="))
    aliases.update(extract_js_object_entries(source, "const adminExerciseAliases="))
    for alias, value in aliases.items():
        match = re.match(r"""^\s*(['"])([A-Za-z_$][\w$]*)\1""", value, re.DOTALL)
        if not match or match.group(2) not in guides:
            fail(f"Exercise catalog: alias {alias} points to an unknown exercise ID.")

    video_match = re.search(
        r"const verifiedVideoExerciseKeys\s*=\s*new Set\(\[(.*?)\]\)",
        source,
        re.DOTALL,
    )
    if not video_match:
        fail("Exercise catalog: verified video exercise set was not found.")
    else:
        video_keys = set(re.findall(r"""["']([A-Za-z_$][\w$]*)["']""", video_match.group(1)))
        unknown_video_keys = sorted(video_keys - set(guides))
        if unknown_video_keys:
            fail(
                "Exercise catalog: video set contains unknown IDs: "
                + ", ".join(unknown_video_keys)
            )

    catalog_marker = "const exerciseCatalog=Object.freeze(Object.fromEntries(exerciseKeys.map(id=>{"
    catalog_at = source.find(catalog_marker)
    if catalog_at < 0:
        fail("Exercise catalog: centralized runtime registry was not found.")
    else:
        catalog_tail = source[catalog_at:]
        required_fields = (
            "id,",
            "name:guide[0],",
            "instructions:guide[1],",
            'workoutHint:guide[2]||"",',
            "muscleGroup:exerciseMuscles[id],",
            "startingPosition:exerciseStart[id],",
            "commonErrors:exerciseErrors[id],",
            "media,",
            "aliases:Object.freeze(",
            "hasVerifiedVideo:verifiedVideoExerciseKeys.has(id),",
        )
        for field in required_fields:
            if field not in catalog_tail:
                fail(f"Exercise catalog: centralized record is missing field mapping {field!r}.")

    legacy_maps = (
        "exerciseGuides",
        "exerciseMuscles",
        "exerciseStart",
        "exerciseErrors",
        "exercisePhotoSets",
        "exerciseGuideAliases",
        "adminExerciseAliases",
        "verifiedVideoExerciseKeys",
        "exerciseVisuals",
    )
    for map_name in legacy_maps:
        if re.search(rf"\b{map_name}\b", page_source):
            fail(
                "Exercise catalog: index.html still contains or reads legacy data map "
                f"{map_name}; data must stay in exercise-catalog.js."
            )

    catalog_script = page_source.find('<script src="./exercise-catalog.js"></script>')
    app_script = page_source.find("<script>\nconst exerciseCatalog=window.FORM_EXERCISE_CATALOG;")
    if catalog_script < 0 or app_script < 0 or catalog_script > app_script:
        fail("Exercise catalog: synchronous catalog script must load before app initialization.")

    if not failures:
        print(
            "Exercise catalog integrity passed: "
            f"{len(guides)} exercise IDs, {len(required_maps)} complete metadata maps, "
            "central runtime registry, and external module loading."
        )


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

        catalog_file = ROOT / "exercise-catalog.js"
        if catalog_file.exists():
            result = subprocess.run(
                [node, "--check", str(catalog_file)],
                capture_output=True,
                text=True,
                check=False,
            )
            if result.returncode:
                details = (result.stderr or result.stdout).strip()
                fail(f"exercise-catalog.js syntax check failed: {details}")
            else:
                smoke = (
                    "global.window={}; require(process.argv[1]); "
                    "const c=window.FORM_EXERCISE_CATALOG; "
                    "const keys=window.FORM_EXERCISE_KEYS; "
                    "if(!c||!Array.isArray(keys)||keys.length!==48||Object.keys(c).length!==48) "
                    "throw new Error('Expected 48 exported exercise records'); "
                    "for(const id of keys){const x=c[id];"
                    "if(!x||x.id!==id||!x.name||!x.instructions||!x.muscleGroup||"
                    "!x.startingPosition||!x.commonErrors||!Array.isArray(x.aliases))"
                    "throw new Error('Incomplete exercise record: '+id);}"
                )
                result = subprocess.run(
                    [node, "-e", smoke, str(catalog_file)],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                if result.returncode:
                    details = (result.stderr or result.stdout).strip()
                    fail(f"exercise-catalog.js runtime smoke check failed: {details}")

check_exercise_catalog()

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
