#!/usr/bin/env python3
"""Dependency-free smoke checks for the static fitness site."""
from __future__ import annotations

import base64
import json
import re
import shutil
import subprocess
import sys
import tempfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
failures = 0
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
    if not page.exists() or not catalog_path.exists():
        fail("Exercise catalog: index.html or exercise-catalog.js is missing.")
        return

    page_source = page.read_text(encoding="utf-8")
    source = catalog_path.read_text(encoding="utf-8")
    if "const exerciseCatalog=Object.freeze({" not in source:
        fail("Exercise catalog: canonical record object is missing.")
        return

    legacy_maps = (
        "exerciseGuides", "exerciseMuscles", "exerciseStart", "exerciseErrors",
        "exercisePhotoSets", "exerciseGuideAliases", "adminExerciseAliases",
        "verifiedVideoExerciseKeys", "exerciseVisuals",
    )
    for name in legacy_maps:
        if re.search(rf"\b{name}\b", source):
            fail(f"Exercise catalog: legacy parallel map remains: {name}.")
        if re.search(rf"\b{name}\b", page_source):
            fail(f"Exercise catalog: index.html references legacy map: {name}.")

    for fragment, label in [
        ("function escapeExerciseHtml(value)", "exercise media HTML attribute escaping"),
        ("function safeExerciseHttpsUrl(value,allowedHosts)", "exercise media HTTPS URL validator"),
        ("safeExerciseHttpsUrl(url,allowedImageHosts)", "exercise image host allowlist"),
        ('new Set(["www.pexels.com"])', "exercise credit URL host allowlist"),
    ]:
        if fragment not in source:
            fail(f"Exercise catalog: missing {label}.")

    safe_render_fragments = [
        ("escapeAdminText(item.name)", "escaped exercise library and guide names"),
        ("escapeAdminText(item.startingPosition)", "escaped exercise starting position"),
        ("escapeAdminText(item.instructions)", "escaped exercise instructions"),
        ("escapeAdminText(item.workoutHint)", "escaped exercise workout hint"),
        ("escapeAdminText(item.commonErrors)", "escaped exercise common errors"),
        ("data-exercise-video=\"'+escapeAdminText(key)", "escaped exercise video data attribute"),
    ]
    for fragment, label in safe_render_fragments:
        if fragment not in page_source:
            fail(f"Exercise catalog: missing {label}.")
    if ">'+item.startingPosition+'</p>" in page_source or ">'+item.commonErrors+'</p>" in page_source:
        fail("Exercise catalog: unescaped exercise text is rendered as HTML.")

    for fragment, label in [
        ("const guideKey=resolveAdminExerciseKey(name);", "workout exercise names resolved through the shared catalog matcher"),
        ("// Normalize aliases too: otherwise ё/е and letter case can silently break valid matches.", "normalized, longest-first exercise aliases"),
        ("return Object.keys(exerciseCatalog).find(key=>normalize(exerciseCatalog[key]?.name)===normalized)||null;", "exact catalog-title fallback to prevent wrong exercise matches"),
        ("encodeURIComponent(guideKey)", "direct full technique link from the workout session"),
        ("data-exercise-video", "verified exercise video control inside the workout session"),
        ('document.getElementById("modalContent").addEventListener("click",e=>{const b=e.target.closest("#sessionContent [data-exercise-video]")', "video delegation from the stable modal host"),
        ('const button=event.target.closest("#sessionContent [data-diary-prefill]");', "diary prefill delegation from dynamically inserted workout content"),
        ("data-diary-reps=\"'+repetitions+", "diary prefill uses parsed repetitions rather than set count"),
        ('window.__FORM_NAVIGATE_TO("training","workoutDiary")', "diary transfer activates the training screen"),
        ("session-exercise-guide-missing", "clear fallback when a workout exercise has no technique guide"),
        ("Уникальных упражнений:", "exercise guide coverage count in admin quality report"),
        ("Упражнения без видеодемонстрации:", "prioritized list of exercises without verified videos"),
        ("Приоритет съёмки собственных видео", "exercise filming priority and recording briefs"),
        ("Карточек с источником фото", "exercise photo-source coverage metric"),
        ("Заполненность библиотеки техники", "exercise card completeness audit in admin report"),
        ("подсказкой по дыханию", "admin report breathing cue coverage"),
        ("Источник фото в каталоге не означает", "limitation of photo-source availability checks"),
        ("биомеханическую точность", "clear limitation of automated exercise text checks"),
    ]:
        if fragment not in page_source:
            fail(f"Workout guidance: missing {label}.")

    for fragment, label in [
        ('id="modalCloseButton"', "program modal close control"),
        ("function openFormModal()", "program modal focus entry point"),
        ('document.getElementById("modalCloseButton")?.focus()', "program modal initial focus"),
        ("if(opener?.isConnected)opener.focus();", "program modal focus restoration"),
        ('if(!modal.classList.contains("open")||e.key!=="Tab")return;', "program modal keyboard focus trap"),
    ]:
        if fragment not in page_source:
            fail(f"Accessibility: missing {label}.")
    if 'document.getElementById("modal").classList.add("open")' in page_source:
        fail("Accessibility: program modal is opened without focus management.")

    navigation_path = ROOT / "navigation-polish.js"
    if not navigation_path.is_file():
        fail("Navigation: dedicated navigation script is missing.")
    else:
        navigation_source = navigation_path.read_text(encoding="utf-8")
        modal_open = page_source[page_source.find("function openFormModal()"):page_source.find("function openFormModal()") + 700]
        modal_close = page_source[page_source.find("function closeModal()"):page_source.find("function closeModal()") + 650]
        popstate_start = navigation_source.find('window.addEventListener("popstate",()=>{')
        popstate_end = navigation_source.find("\n    });", popstate_start)
        popstate_handler = navigation_source[popstate_start:popstate_end] if popstate_start >= 0 and popstate_end > popstate_start else ""
        for fragment, label in [
            ('history.pushState({...history.state,formModal:"open"},"",location.href);', "program modal adds a browser history entry"),
            ("window.__FORM_MODAL_HISTORY__=true;", "program modal history state is tracked"),
        ]:
            if fragment not in modal_open:
                fail(f"Navigation: missing {label}.")
        for fragment, label in [
            ("window.__FORM_MODAL_SKIP_POPSTATE__=true;", "closing the modal by its close button suppresses cleanup popstate"),
            ("history.back();", "closing the modal restores the previous browser history entry"),
        ]:
            if fragment not in modal_close:
                fail(f"Navigation: missing {label}.")
        for fragment, label in [
            ("window.__FORM_MODAL_SKIP_POPSTATE__", "history cleanup popstate guard"),
            ('modal?.classList.contains("open")&&window.__FORM_MODAL_HISTORY__', "browser Back recognizes an open program modal"),
            ('window.closeModal()', "browser Back closes the program modal"),
        ]:
            if fragment not in popstate_handler:
                fail(f"Navigation: missing {label}.")
        if popstate_handler.find('modal?.classList.contains("open")') > popstate_handler.find("restoreLocation()"):
            fail("Navigation: browser Back must close the open program modal before changing tabs.")

        for fragment, label in [
            ('if(!nav.classList.contains("open"))return;', "outside click handler only runs for an open menu"),
            ('event.target.closest("#siteNav, #menuToggle")', "clicks inside the menu or toggle keep the menu open"),
            ('nav.classList.remove("open");', "outside click closes the navigation menu"),
            ('toggle.setAttribute("aria-expanded","false")', "outside click resets the menu expanded state"),
        ]:
            if fragment not in navigation_source:
                fail(f"Navigation: missing {label}.")

        for fragment, label in [
            ('if(open&&event.detail===0)requestAnimationFrame(()=>nav.querySelector("a[href]")?.focus())', "keyboard activation moves focus into the opened menu"),
            ('const menuWasOpen=document.getElementById("siteNav").classList.contains("open");', "Escape detects whether the navigation menu was open"),
            ('if(menuWasOpen)document.getElementById("menuToggle").focus();', "Escape restores focus to the navigation toggle"),
        ]:
            if fragment not in page_source:
                fail(f"Accessibility: missing {label}.")

    catalog_script = page_source.find('<script src="./exercise-catalog.js"></script>')
    app_script = page_source.find("<script>\nconst exerciseCatalog=window.FORM_EXERCISE_CATALOG;")
    if catalog_script < 0 or app_script < 0 or catalog_script > app_script:
        fail("Exercise catalog: catalog must load synchronously before app initialization.")

    sw_path = ROOT / "sw.js"
    if not sw_path.exists():
        fail("Exercise catalog: service worker is missing.")
    else:
        sw_source = sw_path.read_text(encoding="utf-8")
        if '"./exercise-catalog.js"' not in sw_source:
            fail("Exercise catalog: external catalog is missing from the PWA app shell.")
        if not re.search(r'sasha-form-shell-v\d+', sw_source):
            fail("Exercise catalog: PWA cache version must be present after app-shell changes.")

    exercise_modal_script = ROOT / "exercise-page.js"
    if exercise_modal_script.is_file():
        modal_source = exercise_modal_script.read_text(encoding="utf-8")
        for fragment, label in [
            ("let videoOpener=null;", "video modal opener tracking"),
            ("videoOpener.focus();", "video modal focus restoration"),
            ('if(event.key!=="Tab")return;', "video modal keyboard focus trap"),
            ('if(event.key==="Escape"){closeVideo();return;}', "video modal Escape close"),
            ('<span>04</span>Дыхание', "breathing cue section on exercise detail pages"),
        ]:
            if fragment not in modal_source:
                fail(f"Exercise video modal: missing {label}.")
        if "const videoOptionsForExercise=item.hasVerifiedVideo?" not in modal_source:
            fail("Exercise video modal: unverified video mappings must not be shown as verified demonstrations.")

    node = shutil.which("node")
    if not node:
        fail("Node.js is required for exercise catalog runtime checks.")
        return
    with tempfile.TemporaryDirectory(prefix="form-exercise-catalog-") as tmp:
        catalog_file = Path(tmp) / "exercise-catalog.js"
        catalog_file.write_text(source, encoding="utf-8")
        syntax = subprocess.run(
            [node, "--check", str(catalog_file)],
            capture_output=True, text=True, check=False,
        )
        if syntax.returncode:
            fail("exercise-catalog.js syntax check failed: " + (syntax.stderr or syntax.stdout).strip())
            return
        smoke = r"""
global.window = {};
require(process.argv[1]);
const catalog = window.FORM_EXERCISE_CATALOG;
const keys = window.FORM_EXERCISE_KEYS;
const aliases = window.FORM_EXERCISE_ALIASES;
const allowed = new Set(["legs", "chest", "back", "shoulders", "core", "cardio"]);
if (!catalog || !Array.isArray(keys) || keys.length !== 48 || Object.keys(catalog).length !== 48)
  throw new Error("Expected exactly 48 canonical exercise records");
if (!Object.isFrozen(catalog) || !Object.isFrozen(keys) || !Object.isFrozen(aliases))
  throw new Error("Catalog exports must be immutable");
if (new Set(keys).size !== 48) throw new Error("Exercise IDs must be unique");
for (const id of keys) {
  const x = catalog[id];
  if (!x || x.id !== id || !x.name || !x.instructions || !x.startingPosition || !x.commonErrors)
    throw new Error("Missing required field: " + id);
  if (!allowed.has(x.muscleGroup)) throw new Error("Invalid muscle group: " + id);
  if (!Array.isArray(x.guide) || x.guide[0] !== x.name || x.guide[1] !== x.instructions)
    throw new Error("Legacy guide compatibility mismatch: " + id);
  if (!Array.isArray(x.aliases) || typeof x.hasVerifiedVideo !== "boolean")
    throw new Error("Invalid aliases/video flag: " + id);
  if (!x.media || !x.media.alt || !x.media.source)
    throw new Error("Missing media metadata: " + id);
  if (x.media.images && (!Array.isArray(x.media.images) || !x.media.images.length ||
      x.media.images.some(url => !/^https:\/\//.test(url))))
    throw new Error("Invalid media image URLs: " + id);
  if (x.media.id && typeof x.media.id !== "string")
    throw new Error("Invalid media ID: " + id);
  if (x.visual !== null && (!Array.isArray(x.visual) || x.visual.length !== 3))
    throw new Error("Invalid visual hints: " + id);
  if (!Object.isFrozen(x) || !Object.isFrozen(x.aliases) || !Object.isFrozen(x.guide))
    throw new Error("Record arrays must be immutable: " + id);
}
for (const [alias, id] of Object.entries(aliases))
  if (!alias.trim() || !catalog[id]) throw new Error("Alias points to unknown ID: " + alias);
const normalize = value => String(value || "").toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/g, " ").replace(/\s+/g, " ").trim();
const resolve = value => {
  const name = normalize(value);
  if (!name) return null;
  const alias = Object.entries(aliases)
    .map(([label, id]) => ({ label: normalize(label), id }))
    .filter(item => item.label)
    .sort((a, b) => b.label.length - a.label.length)
    .find(item => name === item.label);
  if (alias && catalog[alias.id]) return alias.id;
  return keys.find(id => normalize(catalog[id].name) === name) || null;
};
const expectedMatches = {
  "Гоблет-присед": "gobletSquat",
  "Болгарский сплит-присед": "splitSquat",
  "Жим гантелей лёжа": "dumbbellBench",
  "Жим гантелей сидя": "press",
  "Жим гантелей на наклонной скамье": "inclinePress",
  "Жим штанги лёжа или тренажёр": "benchOrMachine",
  "Присед со штангой или гакк-присед": "squatOrHack",
  "Ягодичный мост со штангой": "barbellGluteBridge",
  "Тяга верхнего блока нейтральным хватом": "neutralLatPulldown",
  "Подъём на носки сидя": "seatedCalfRaise",
  "Дорожка или эллипс": "cardioChoice",
  "FACE PULL": "facePull",
  "ГОРИЗОНТАЛЬНАЯ ТЯГА ТРЕНАЖЁРА": "cableRow",
  "Жим в тренажёре на грудь": "machineChestPress",
  "Жим гантелей лёжа": "dumbbellBench",
  "Жим гантелей сидя": "press"
};
for (const [name, expected] of Object.entries(expectedMatches)) {
  const actual = resolve(name);
  if (actual !== expected) throw new Error("Wrong exercise mapping for " + name + ": expected " + expected + ", got " + actual);
}
for (const ambiguous of ["жим гантелей лё", "тяга верхнего блока нейтраль"]) {
  if (resolve(ambiguous) !== null)
    throw new Error("Ambiguous partial exercise name must not resolve: " + ambiguous);
}
if (keys.filter(id => typeof catalog[id].breathing === "string" && catalog[id].breathing.trim()).length !== 48)
  throw new Error("Every exercise must have a non-empty breathing cue");
if (keys.filter(id => catalog[id].media && catalog[id].media.alt && catalog[id].media.source &&
    (catalog[id].media.id || (Array.isArray(catalog[id].media.images) && catalog[id].media.images.length))).length !== 48)
  throw new Error("Every exercise must have a photo source in the catalog");
if (keys.filter(id => catalog[id].hasVerifiedVideo).length !== 48)
  throw new Error("All 48 exercises must have a mapped demonstration");
if (keys.filter(id => catalog[id].adaptations && catalog[id].adaptations.easier && catalog[id].adaptations.alternative).length !== 48)
  throw new Error("Every exercise must include an easier variation and a practical substitution");
const allowedImageHosts = new Set([
  "raw.githubusercontent.com", "domf5oio6qrcr.cloudfront.net", "images.pexels.com"
]);
const allowedCreditHosts = new Set([
  "www.pexels.com", "www.health.harvard.edu", "github.com"
]);
for (const id of keys) {
  const html = window.FORM_EXERCISE_VISUAL(id);
  if (!html) throw new Error("Missing exercise visual output: " + id);
  if (/\bonerror\s*=|javascript:/i.test(html))
    throw new Error("Unsafe markup in exercise visual: " + id);
  const imageUrls = [...html.matchAll(/src="([^"]+)"/g)].map(match => match[1]);
  if (!imageUrls.length) throw new Error("Exercise visual has no image: " + id);
  for (const raw of imageUrls) {
    const url = new URL(raw.replace(/&amp;/g, "&"));
    if (url.protocol !== "https:" || !allowedImageHosts.has(url.hostname))
      throw new Error("Unapproved exercise image URL: " + id + " " + raw);
  }
  for (const match of html.matchAll(/href="([^"]+)"/g)) {
    const url = new URL(match[1].replace(/&amp;/g, "&"));
    if (url.protocol !== "https:" || !allowedCreditHosts.has(url.hostname))
      throw new Error("Unapproved exercise credit URL: " + id + " " + match[1]);
  }
}
if (!window.FORM_EXERCISE_VISUAL("squat").includes("Приседание"))
  throw new Error("Visual renderer smoke test failed");
"""
        result = subprocess.run(
            [node, "-e", smoke, str(catalog_file)],
            capture_output=True, text=True, check=False,
        )
        if result.returncode:
            fail("exercise catalog runtime smoke check failed: " + (result.stderr or result.stdout).strip())
        else:
            print("Exercise catalog integrity passed: 48 canonical records, metadata, aliases, media, visuals, 48 mapped video flags, and frozen exports.")


# Keep the exercise catalog, detail-page videos, and in-workout controls synchronized.
index_html = (ROOT / "index.html").read_text(encoding="utf-8")
detail_page_source = (ROOT / "exercise-page.js").read_text(encoding="utf-8")
catalog_source = (ROOT / "exercise-catalog.js").read_text(encoding="utf-8")
catalog_records = extract_js_object_entries(catalog_source, "const exerciseCatalog=Object.freeze(")
detail_video_map = extract_js_object_entries(detail_page_source, "const videos=")
session_video_map = extract_js_object_entries(index_html, "const videos=")
verified_video_keys = {
    key for key, record in catalog_records.items()
    if "hasVerifiedVideo:true" in record
}
if set(detail_video_map) != verified_video_keys:
    fail("Exercise detail video map must match the verified exercise catalog flags.")
if set(session_video_map) != verified_video_keys:
    fail("Workout-session video map must match the verified exercise catalog flags.")
if detail_video_map != session_video_map:
    fail("Exercise detail and workout-session video IDs must match exactly.")

# Keep missing-video states honest and distinguish open-source demonstrations from trainer-owned footage.
if "Видео для этого упражнения пока не добавлено. Используй фото, схему движения и пошаговое описание." not in detail_page_source:
    fail("Exercise detail page must show an explicit fallback when no video is available.")
if "Это сторонняя демонстрация с YouTube, а не авторская съёмка тренера." not in detail_page_source:
    fail("Exercise detail page must disclose that YouTube demonstrations are not trainer-owned footage.")
if "Пока без видео" not in detail_page_source:
    fail("Exercise detail page must label exercises without a video clearly.")
for label, video_map in (("exercise detail", detail_video_map), ("workout session", session_video_map)):
    for key, video_id in video_map.items():
        candidate_id = video_id.strip().strip('"').strip("'")
        if not re.fullmatch(r"[A-Za-z0-9_-]{11}", candidate_id):
            fail(f"{label} video ID must be an 11-character YouTube ID: {key}")

def check_program_seo() -> None:
    """Keep the four public program landing pages discoverable and self-consistent."""
    # The public program catalog must render a useful state when the initial network request rejects.
    if 'console.error("Supabase programs:",lastError||result?.error);return;' not in (ROOT / "index.html").read_text(encoding="utf-8"):
        fail("Program catalog network failure handling is missing.")
    base_url = "https://wwwsasharomanov2026-png.github.io/fitness-courses/"
    slugs = ("fat", "mass", "start", "strength")
    expected_frequency = {
        "fat": "три занятия в неделю",
        "mass": "4 тренировки в неделю по схеме «верх / низ тела»",
        "start": "3 тренировки всего тела в неделю",
        "strength": "три занятия в неделю",
    }
    sitemap_path = ROOT / "sitemap.xml"
    robots_path = ROOT / "robots.txt"
    if not sitemap_path.is_file() or not robots_path.is_file():
        fail("SEO: robots.txt or sitemap.xml is missing.")
        return

    sitemap = sitemap_path.read_text(encoding="utf-8")
    robots = robots_path.read_text(encoding="utf-8")
    if f"Sitemap: {base_url}sitemap.xml" not in robots:
        fail("SEO: robots.txt must reference the canonical sitemap URL.")

    seen_titles: set[str] = set()
    seen_canonicals: set[str] = set()
    for slug in slugs:
        relative = f"programs/{slug}/index.html"
        page_path = ROOT / relative
        if not page_path.is_file():
            fail(f"SEO: required program landing page is missing: {relative}.")
            continue
        page = page_path.read_text(encoding="utf-8")
        expected_url = f"{base_url}programs/{slug}/"
        title_match = re.search(r"<title>\s*(.*?)\s*</title>", page, re.IGNORECASE | re.DOTALL)
        description_match = re.search(
            r'<meta\s+name="description"\s+content="([^"]+)"', page, re.IGNORECASE
        )
        canonical_match = re.search(
            r'<link\s+rel="canonical"\s+href="([^"]+)"', page, re.IGNORECASE
        )
        robots_match = re.search(
            r'<meta\s+name="robots"\s+content="([^"]+)"', page, re.IGNORECASE
        )
        og_url_match = re.search(
            r'<meta\s+property="og:url"\s+content="([^"]+)"', page, re.IGNORECASE
        )
        og_title_match = re.search(
            r'<meta\s+property="og:title"\s+content="([^"]+)"', page, re.IGNORECASE
        )
        og_description_match = re.search(
            r'<meta\s+property="og:description"\s+content="([^"]+)"', page, re.IGNORECASE
        )
        required = (
            (title_match, "title"),
            (description_match, "meta description"),
            (canonical_match, "canonical URL"),
            (robots_match, "robots directive"),
            (og_url_match, "Open Graph URL"),
            (og_title_match, "Open Graph title"),
            (og_description_match, "Open Graph description"),
        )
        missing = [label for match, label in required if not match]
        if missing:
            fail(f"SEO: {relative} is missing: {', '.join(missing)}.")
            continue

        title = title_match.group(1).strip()
        description = description_match.group(1).strip()
        if expected_frequency[slug] not in page.lower():
            fail(f"Program content: {relative} must clearly state its weekly training frequency.")
        expected_price = {"fat": "149", "mass": "169", "start": "129", "strength": "149"}[slug]
        if f"Стоимость программы — {expected_price} BYN." not in page:
            fail(f"Program content: {relative} must clearly display the published {expected_price} BYN price.")
        canonical = canonical_match.group(1).strip()
        if not title or not description:
            fail(f"SEO: {relative} must have a non-empty title and description.")
        if canonical != expected_url or og_url_match.group(1).strip() != expected_url:
            fail(f"SEO: {relative} canonical and Open Graph URLs must match {expected_url}.")
        if "index" not in robots_match.group(1).lower() or "follow" not in robots_match.group(1).lower():
            fail(f"SEO: {relative} must allow indexing and link following.")
        og_title = og_title_match.group(1).strip()
        if not og_title or not title.startswith(og_title):
            fail(f"SEO: {relative} Open Graph title must match the descriptive page-title prefix.")
        if og_description_match.group(1).strip() != description:
            fail(f"SEO: {relative} Open Graph description must match its meta description.")
        if title in seen_titles:
            fail(f"SEO: duplicate program page title: {title}.")
        if canonical in seen_canonicals:
            fail(f"SEO: duplicate canonical URL: {canonical}.")
        seen_titles.add(title)
        seen_canonicals.add(canonical)
        if f"<loc>{expected_url}</loc>" not in sitemap:
            fail(f"SEO: sitemap.xml is missing {expected_url}.")

    print("Program SEO checks passed: unique titles, descriptions, canonical URLs, index directives, social metadata, robots sitemap reference, and all four sitemap entries.")

def check_privacy_export_description() -> None:
    privacy = (ROOT / "privacy.html").read_text(encoding="utf-8")
    required = (
        "может скачать JSON-копию своих заказов",
        "Файл формируется в браузере и не отправляется сайтом сторонним сервисам",
        "храни его в безопасном месте",
    )
    for phrase in required:
        if phrase not in privacy:
            fail(f"Privacy export description is missing: {phrase!r}.")
    print("Privacy export description checks passed.")


def check_account_sync_copy() -> None:
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    required = (
        "После входа отметки тренировок и заметки синхронизируются с аккаунтом",
        "Войди в аккаунт, чтобы тренировки сохранялись и были доступны с любого устройства.",
        "Войди в аккаунт, чтобы тренировки, календарь и заметки сохранялись и были доступны с любого устройства.",
        "Войди в аккаунт, чтобы календарь, заметки и отметки подходов сохранялись и были доступны с любого устройства.",
    )
    for phrase in required:
        if phrase not in html:
            fail(f"Account sync guidance is missing or outdated: {phrase!r}.")
    print("Account sync guidance checks passed.")



def check_customer_journey_flow() -> None:
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    navigation = (ROOT / "navigation-polish.js").read_text(encoding="utf-8")
    if 'window.addEventListener("hashchange",restoreLocation);' not in navigation:
        fail("Program preview account navigation must handle programmatic hash changes.")
    required = (
        ('id="cards"', "program catalogue entry point"),
        ('id="account"', "account destination"),
        ('id="authForm"', "account form"),
        ('id="customerOrdersPanel"', "customer order area"),
        ('id="goToAccount"', "program preview account action"),
        ('window.__FORM_NAVIGATE_TO?.("profile","account")', "program preview switches to the account screen"),
        ('history.replaceState({screen:"profile",anchor:"account"},"","#account")', "program preview preserves the account route in browser history"),
        ("function rememberPendingProgram(id)", "remember selected program before authentication"),
        ('sessionStorage.setItem("sashaPendingProgramAfterAuth",id)', "persist selected program for the session"),
        ("async function resumePendingProgramAfterAuth()", "resume selected program after authentication"),
        ("await showProgram(id)", "reopen selected program after authentication"),
        ("formSupabase.auth.signInWithPassword({email,password})", "email and password sign-in"),
        ("formSupabase.auth.signUp({email,password})", "account registration"),
        ('formSupabase.from("orders").insert({user_id:authData.user.id,program_id:p.dbId,amount:p.price,currency:p.currency,status:"pending"})', "pending order creation"),
        ('.select("id,status,amount,currency")', "read the persisted amount and currency for existing and new orders"),
        ("const orderAmount=order.amount??p.price;", "use the persisted order amount for checkout"),
        ("const orderCurrency=order.currency||p.currency;", "use the persisted order currency for checkout"),
        ('new Set(orders.filter(o=>o.status==="paid").map(o=>o.program_id)).size', "count distinct paid programs rather than orders"),
        ('"К оплате: "+orderAmount+" "+orderCurrency', "show the saved order amount in the payment summary"),
        ('"Сумма: "+orderAmount+" "+orderCurrency', "send the saved order amount in payment messages"),
        ('if(orderError?.code==="23505")', "duplicate order recovery"),
        ('in("status",["pending","paid"])', "existing pending or paid order lookup"),
        ('wa.me/375256302262?text=', "manual payment contact after order creation"),
        ('"Заказ создан и ожидает оплаты. Доступ откроется после подтверждения оплаты."', "clear pending-payment state"),
    )
    for fragment, label in required:
        if fragment not in html:
            fail(f"Customer journey is missing {label}: {fragment!r}.")
    print("Customer journey flow checks passed.")

def check_print_report_isolation() -> None:
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    base_css_path = ROOT / "home-base.css"
    base_css = base_css_path.read_text(encoding="utf-8") if base_css_path.is_file() else ""
    combined = html + "\\n" + base_css
    required = (
        "body.print-nutrition #nutritionPrintReport,body.print-nutrition #nutritionPrintReport *,body.print-training #trainingPrintReport,body.print-training #trainingPrintReport *",
        'function printPreparedReport(type)',
        'document.body.classList.add(type==="nutrition"?"print-nutrition":"print-training")',
        'window.addEventListener("afterprint",()=>document.body.classList.remove("print-nutrition","print-training"),{once:true})',
        'printPreparedReport("nutrition")',
        'printPreparedReport("training")',
    )
    for phrase in required:
        if phrase not in combined:
            fail(f"Print report isolation is missing: {phrase!r}.")
    print("Print report isolation checks passed.")


check_account_sync_copy()
check_customer_journey_flow()
check_print_report_isolation()
check_privacy_export_description()
pages = sorted(ROOT.rglob("*.html"))
if not pages:
    fail("No HTML pages found.")

main_page = ROOT / "index.html"
if main_page.is_file():
    main_source = main_page.read_text(encoding="utf-8")
    auth_ui = main_source.split("function showAuthState(session){", 1)[-1].split("\n}", 1)[0]
    if "setNutritionUser(user).catch(" not in auth_ui or "Nutrition sync:" not in auth_ui:
        fail("Shared auth initialization must restore nutrition and handle rejected promises.")
    if main_source.count("formSupabase.auth.getSession().then(") != 1:
        fail("Initial account and nutrition state must use a single session lookup.")
    session_start = main_source.find("formSupabase.auth.getSession().then(")
    auth_listener = main_source.find("formSupabase.auth.onAuthStateChange", session_start)
    if session_start < 0 or auth_listener < 0:
        fail("Initial Supabase session restoration must remain present.")
    elif "}).catch(error=>" not in main_source[session_start:auth_listener]:
        fail("Initial Supabase session restoration must handle rejected promises.")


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
    service_worker_file = ROOT / "sw.js"
    if service_worker_file.is_file():
        result = subprocess.run(
            [node, "--check", str(service_worker_file)],
            capture_output=True,
            text=True,
            check=False,
        )
        if result.returncode:
            details = (result.stderr or result.stdout).strip()
            fail(f"sw.js syntax check failed: {details}")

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
check_program_seo()

# PostHog must not load before the visitor explicitly grants analytics consent.
posthog_homepage = (ROOT / "index.html").read_text(encoding="utf-8")
posthog_block = next((match.group(1) for match in re.finditer(r"<script\b(?![^>]*src=)[^>]*>([\s\S]*?)</script\s*>", posthog_homepage, re.I) if "initPosthog" in match.group(1)), "")
for consent_fragment, label in (
    ('if(window.FORM_ANALYTICS_CONSENT==="granted")initPosthog();', "initialize analytics only after existing consent is granted"),
    ('if(choice==="granted")initPosthog();', "initialize analytics only after consent is newly granted"),
    ('else if(window.posthog)window.posthog.opt_out_capturing();', "stop analytics after consent is withdrawn"),
):
    if consent_fragment not in posthog_block:
        fail(f"PostHog consent gate is missing {label}.")

# Workout diary analytics must distinguish estimated strength from a tested one-rep max.
diary_homepage = (ROOT / "index.html").read_text(encoding="utf-8")

# Archived orders remain in the database, but the public site no longer renders
# a test/archive history panel or requests archived rows for the admin listing.
for archive_ui_fragment, label in (
    ("История тестовых заказов", "archived test-order heading"),
    ('id="archivedOrdersList"', "archived order list container"),
    ('not("archived_at","is",null)', "archived-order listing query"),
):
    if archive_ui_fragment in diary_homepage:
        fail(f"Archived order UI should be hidden: {label}.")
if '<section id="adminPanel" hidden>' not in diary_homepage:
    fail("Admin order tools must remain hidden by default.")
if "Тестовая запись · перенесена в историю" in diary_homepage:
    fail("Order archive must not label every archived order as a test record.")

# Mobile navigation accessible names must include their visible labels.
homepage = (ROOT / "index.html").read_text(encoding="utf-8")

# Workout analytics summarize complete sessions and compare only against earlier loaded records.
for analytics_fragment, label in (
    ('id="diaryWorkoutVolume"', "latest workout total volume"),
    ('id="diaryWorkoutExerciseCount"', "exercise count"),
    ('id="diaryWorkoutSetCount"', "set count"),
    ('id="diaryWorkoutPrCount"', "new personal records"),
    ('id="diaryWorkoutComparison"', "previous workout comparison"),
    ("function renderLatestWorkoutInsights(rows)", "workout analytics renderer"),
    ("sessionKey(row)!==activeWorkoutSession?.id", "exclude an in-progress workout from completed-workout analytics using either session identifier"),
    ("activeWorkoutSession=result.data||null;activeWorkoutSessionRestored=!!activeWorkoutSession;renderWorkoutSessionPanel();renderDiaryPlanDayWorkspace();if(workoutDiaryRows.length)renderDiaryAnalytics();", "refresh active-session and day-plan workspace after restoration"),
    ("sessionKey(row)!==current.id&&sessionKey(row)!==activeWorkoutSession?.id", "exclude both current and active sessions from prior record baseline using either session identifier"),
    ("item.first.program_name===current.first.program_name", "compare same training program"),
    ("const draftSnapshot=JSON.stringify({exercise,program:", "capture the workout form before saving"),
    ("const draftUnchanged=currentDraft===draftSnapshot", "preserve edits made while a save is in flight"),
    ("weight:row.querySelector(\"[data-set-weight]\").value===\"\"?null:Number(row.querySelector(\"[data-set-weight]\").value)", "compare blank weights as null when preserving the diary draft"),
    ("Новые изменения в форме оставлены — их ещё нужно сохранить.", "tell the user when newer unsaved edits were preserved"),
    ("reps<=12?weight*(1+reps/30):null", "labelled estimated one-rep max range"),
):
    if analytics_fragment not in homepage:
        fail(f"Workout analytics is missing {label}: {analytics_fragment!r}.")
for required_diary_feature in (
    'id="diaryEstimatedMax"',
    'id="diaryFourWeekReport"',
    'id="diaryFourWeekSessions"',
    'id="diaryFourWeekNote"',
    'workoutDiaryHasMore?"Отчёт рассчитан по уже загруженным записям.',
    'const activeSessionId=activeWorkoutSession?.id||null;',
    'row.workout_session_id!==activeSessionId&&row.session_id!==activeSessionId',
    'id="diaryEstimatedExercise"',
    'const estimateOneRepMax=row=>',
    'reps<=12?weight*(1+reps/30):null',
    'оценка силы · 1ПМ',
):
    if required_diary_feature not in diary_homepage:
        fail(f"Workout diary strength analytics is missing: {required_diary_feature!r}.")

# Dynamically added set rows use the right mobile keyboards and carry forward the last working weight.
for quick_entry_fragment, label in (
    ('inputmode="numeric" enterkeyhint="next" autocomplete="off" min="1" max="100"', "numeric repetition keyboard and next-field action"),
    ('inputmode="decimal" enterkeyhint="next" autocomplete="off" min="0" max="2000"', "decimal weight keyboard and next-field action"),
    ('next.querySelector("[data-set-weight]").value=last.querySelector("[data-set-weight]").value;', "copy previous set weight into a new set"),
):
    if quick_entry_fragment not in diary_homepage:
        fail(f"Workout diary quick-entry behavior is missing {label}.")

# Deleting a diary row must return the deleted id; an empty result is not reported as success.
for delete_fragment, label in (
    ('.delete().eq("id",button.dataset.deleteDiary).eq("user_id",owner).select("id").maybeSingle()', "verify the deleted row belongs to the signed-in user"),
    ('if(!deletedRow){button.disabled=false;', "handle a stale or already-missing diary row"),
):
    if delete_fragment not in diary_homepage:
        fail(f"Workout diary deletion is missing {label}.")

# Workout diary completion requires an explicit confirmation separate from autosaved sets.
diary_completion = (ROOT / "index.html").read_text(encoding="utf-8")
if 'if(!confirm("Завершить тренировку? Все сохранённые упражнения и подходы останутся в дневнике."))return;' not in diary_completion:
    fail("Finishing a workout must require explicit confirmation after autosaving sets.")
if 'const {error}=await formSupabase.from("workout_logs").insert(payload);' not in diary_completion:
    fail("Workout sets must remain autosaved independently of workout completion.")

# Mobile workout set fields must request suitable numeric keyboards and remain easy to tap.
for input_mode, field in (
    ('inputmode="numeric" enterkeyhint="next" autocomplete="off" min="1" max="100"', "repetitions"),
    ('inputmode="decimal" enterkeyhint="next" autocomplete="off" min="0" max="2000"', "weight"),
):
    if input_mode not in diary_completion:
        fail(f"Workout diary {field} input must expose a mobile-friendly numeric keyboard.")
if diary_completion.count('inputmode="numeric" enterkeyhint="next" autocomplete="off"') < 3:
    fail("All three initial workout set rows must request a numeric keyboard for repetitions.")
if diary_completion.count('inputmode="decimal" enterkeyhint="next" autocomplete="off"') < 3:
    fail("All three initial workout set rows must request a decimal keyboard for weight.")
if 'inputmode="numeric" enterkeyhint="next" autocomplete="off"' not in diary_homepage:
    fail("Dynamically added workout sets must retain mobile numeric input hints.")
diary_css = (ROOT / "training-diary-polish.css").read_text(encoding="utf-8")
dashboard_css = (ROOT / "dashboard-polish.css").read_text(encoding="utf-8")
if 'min-height:48px' not in dashboard_css or 'font-size:16px' not in diary_css:
    fail("Mobile workout set fields must remain large enough to tap without iOS input zoom.")
if '#workoutDiary .diary-session-panel[hidden]{display:none!important}' not in diary_css:
    fail("Inactive workout session panel must remain hidden until a session is available.")


# Workout diary writes must be owner-scoped, idempotent and recover safely from uncertain network results.
for diary_write_guard, label in (
    ("const owner=diaryUserId,mutationVersion=diaryMutationVersion;", "owner and mutation snapshot before save"),
    ("pendingSave:{sessionId,snapshot:draftSnapshot}", "persisted idempotency key and exact draft snapshot"),
    ('if(owner!==diaryUserId||mutationVersion!==diaryMutationVersion)return;', "stale account response guard after write"),
    ('.eq("user_id",owner).eq("session_id",sessionId)', "owner-scoped idempotency verification"),
    ("const alreadySaved=!verification.error&&verifiedRows.length===payload.length", "complete-batch verification before accepting a retry"),
    ('btn.disabled=true;btn.textContent="Сохраняем подходы…";', "save button lock during insert"),
    ('if(!alreadySaved)throw error;', "uncertain save must not silently clear the draft"),
    ("const owner=diaryUserId,session=activeWorkoutSession,button=", "owner-scoped workout completion"),
    ('.eq("id",session.id).eq("user_id",owner).is("finished_at",null)', "conditional single completion update"),
):
    if diary_write_guard not in diary_completion:
        fail(f"Workout diary write-safety guard is missing {label}: {diary_write_guard!r}.")

# The responsive visual test must initialize its per-viewport failure list before route-specific assertions.
visual_test_path = ROOT / "scripts" / "visual-regression.mjs"
if not visual_test_path.is_file():
    fail("Responsive visual regression script is missing.")
else:
    visual_test = visual_test_path.read_text(encoding="utf-8")
    capture_start = visual_test.find("async function capture(route, viewport)")
    failures_init = visual_test.find("const localFailures = [];", capture_start)
    first_failure_use = visual_test.find("localFailures.push(", capture_start)
    if capture_start < 0 or failures_init < 0 or first_failure_use < 0 or failures_init > first_failure_use:
        fail("Responsive visual test must initialize localFailures before any route-specific assertion.")

print("Workout completion confirmation checks passed.")


# Workout diary drafts must restore a valid saved date instead of silently replacing it with today.
if 'if(typeof date==="string"&&/^\\d{4}-\\d{2}-\\d{2}$/.test(date))' not in homepage:
    fail("Workout diary draft must validate and restore YYYY-MM-DD dates.")
diary_user_setup_start = homepage.find("function setWorkoutDiaryUser(user)")
diary_user_setup_end = homepage.find("async function loadWorkoutDiary()", diary_user_setup_start)
diary_user_setup = homepage[diary_user_setup_start:diary_user_setup_end]
if "const draftRestored=restoreWorkoutDiaryDraft(user.id);" not in diary_user_setup:
    fail("Workout diary must restore the signed-in user's saved draft.")
elif diary_user_setup.find("const draftRestored=restoreWorkoutDiaryDraft(user.id);") < diary_user_setup.find('document.getElementById("diaryDate").value=localDateString(new Date());'):
    fail("Workout diary must not overwrite the restored draft date with today's date.")

# Account switches invalidate in-flight active-session reads and restore diary controls.
for diary_guard, label in (
    ("let activeWorkoutSessionLoadVersion=0;", "active-session request version"),
    ("const loadVersion=++activeWorkoutSessionLoadVersion;", "active-session request token"),
    ("loadVersion!==activeWorkoutSessionLoadVersion", "stale active-session response guard"),
    ("function resetDiaryActionButtons()", "diary action-button reset helper"),
    ('["diaryLoadMore","Загрузить ещё записи"]', "pagination button reset"),
    ("diaryMutationVersion++;diaryUserId=user.id;workoutDiaryLoadVersion++;activeWorkoutSessionLoadVersion++;resetDiaryActionButtons();", "account-switch invalidation and control reset"),
    ("activeWorkoutSessionLoadVersion++;diaryMutationVersion++;resetDiaryActionButtons();", "logout invalidation and control reset"),
):
    if diary_guard not in homepage:
        fail(f"Workout diary account-switch protection is missing {label}: {diary_guard!r}.")

# Admin program QA should surface large week-to-week workload changes for trainer review.
for audit_fragment, label in (
    ("weekSummaries.forEach((item,index)=>", "week-to-week comparison"),
    ("Math.abs(percent)>=25", "large workload-change threshold"),
    ("оценка рабочих подходов меняется на", "actionable workload-change warning"),
    ("item.changeLabel", "visible weekly change label"),
):
    if audit_fragment not in homepage:
        fail(f"Program progression audit is missing {label}: {audit_fragment!r}.")

# Exercise history must aggregate individual sets into per-exercise training sessions.
for history_fragment, label in (
    ('const exerciseSessions=new Map()', "per-exercise session grouping"),
    ('row.session_id||((row.workout_session_id||"legacy-date:"+row.workout_date)+"|"+row.exercise)', "stable grouping for set and legacy records"),
    ('const previousWeighted=weightedSessions[weightedSessions.length-2]||null;', "previous weighted exercise-session comparison"),
    ('Последние подходы', "latest individual working sets"),
    ('до 10 последних тренировок из уже загруженных записей дневника', "transparent loaded-history scope"),
):
    if history_fragment not in homepage:
        fail(f"Exercise progress history is missing {label}: {history_fragment!r}.")

# Workout diary must support individual sets, session grouping and a usable rest timer.
for required_workout_feature in (
    'id="diarySetRows"',
    'data-set-reps',
    'data-set-weight',
    'id="diaryRestStart"',
    'id="diaryRestDisplay"',
    'session_id:sessionId',
    'set_number:set.set_number',
    'data-delete-diary="',
    'data-edit-diary="',
    'id="diaryCancelEdit"',
    'editingDiaryRowId=null',
    'update({weight_kg:sets[0].weight,reps:sets[0].reps,notes:note}).eq("id",rowId).eq("user_id",owner).select("id").maybeSingle()',
    'if(!diaryUserId||editingDiaryRowId||editingDiaryRows)return;',
    'data-edit-diary-group="',
    'editingDiaryRows=null',
    'if(editingDiaryRows){',
    'updates.length',
):
    if required_workout_feature not in diary_homepage:
        fail(f"Set-by-set workout diary is missing: {required_workout_feature!r}.")

# The diary can start, resume, and finish a complete multi-exercise workout.
for required_session_feature in (
    'id="diaryStartWorkout"',
    'id="diaryFinishWorkout"',
    'async function loadActiveWorkoutSession(owner)',
    'async function startWorkoutSession()',
    'async function finishWorkoutSession()',
    'activeWorkoutSessionRestored?"Тренировка восстановлена":"Тренировка идёт"',
    'panel.classList.toggle("is-restored",active&&activeWorkoutSessionRestored)',
    "Продолжай начатое занятие · ",
    "function workoutSessionElapsedLabel(session)",
    "function updateWorkoutSessionStatus()",
    "setInterval(updateWorkoutSessionStatus,30000)",
    "clearInterval(workoutSessionTicker)",
    "workoutSessionElapsedLabel(activeWorkoutSession)",
    "restoredDraft?.pendingSave?",
    "тот же ключ операции",

    'workout_session_id:activeWorkoutSession?.id||null',
    'row.workout_session_id||row.session_id||("legacy:"+row.id)',
    'Тренировка · "+exerciseCount+" упражн. · "+setCount+" подходов',
):
    if required_session_feature not in diary_homepage:
        fail(f"Complete workout session workflow is missing: {required_session_feature!r}.")

# Complete workout sessions are owner-scoped and preserve existing exercise-level set sessions.
workout_session_migration = (ROOT / "supabase/migrations/20261212135638_add_complete_workout_sessions.sql").read_text(encoding="utf-8")
for fragment, label in [
    ("create table if not exists public.workout_sessions", "complete workout sessions table"),
    ("alter table public.workout_sessions enable row level security", "complete workout session RLS"),
    ("using ((select auth.uid()) = user_id)", "workout session owner policies"),
    ("with check ((select auth.uid()) = user_id)", "workout session insert/update owner policies"),
    ("workout_sessions_one_active_per_user_idx", "one active workout per account"),
    ("add column if not exists workout_session_id uuid", "workout log workout session reference"),
    ("on delete set null", "workout history survives session metadata deletion"),
]:
    if fragment not in workout_session_migration:
        fail(f"Complete workout session migration is missing {label}: {fragment!r}.")
for visible_label, accessible_name in (
    ("<small>Главная</small>", 'aria-label="Главная"'),
    ("<small>Планы</small>", 'aria-label="Планы"'),
    ("<small>Тренировки</small>", 'aria-label="Тренировки"'),
    ("<small>Питание</small>", 'aria-label="Питание"'),
    ("<small>Отзывы</small>", 'aria-label="Отзывы"'),
    ("<small>Кабинет</small>", 'aria-label="Кабинет"'),
):
    if visible_label not in homepage or accessible_name not in homepage:
        fail(f"Accessibility: mobile navigation label {visible_label} must be included in its accessible name.")

# Homepage base styles are externalized, preloaded and minified for repeat visits.
base_stylesheet = ROOT / "home-base.css"
base_stylesheet_minified = ROOT / "home-base.min.css"
if not base_stylesheet.is_file() or not base_stylesheet_minified.is_file():
    fail("Homepage source and generated minified base stylesheets must both be present.")
elif base_stylesheet_minified.stat().st_size >= base_stylesheet.stat().st_size:
    fail("Homepage minified base stylesheet must be smaller than its readable source.")
if '<link rel="preload" as="style" href="./home-base.min.css?v=1">' not in homepage:
    fail("Homepage minified base stylesheet must be preloaded.")
if '<link rel="stylesheet" href="./home-base.min.css?v=1">' not in homepage:
    fail("Homepage must load its minified external base stylesheet.")

# Homepage hero uses the owner's local photo with responsive WebP delivery and a PNG fallback.
hero_preload = re.search(r'<link rel="preload" as="image"[^>]+>', homepage)
hero_picture = re.search(r'<picture class="hero-picture">.*?</picture>', homepage, re.DOTALL)
hero_image = re.search(r'<img class="hero-photo"[^>]+>', homepage)
hero_base = "assets/phone"
hero_srcset = "assets/phone400.webp 400w, assets/phone640.webp 640w, assets/phone.webp 1086w"
hero_sizes = "(max-width: 1000px) 45vw, 320px"
if 'srcset="assets/telegram432.webp 432w, assets/telegram864.webp 864w"' not in homepage:
    fail("Telegram showcase must include both responsive WebP variants.")
for name in ("phone.webp","phone400.webp","phone640.webp","telegram432.webp","telegram864.webp","telegram-form.jpg","trainer-form.webp"):
    if not (ROOT / "assets" / name).is_file() or "assets/" + name not in homepage:
        fail(f"Missing showcase asset {name}")
if not hero_preload or not hero_picture or not hero_image:
    fail("Homepage hero must preload and render its responsive lead image.")
else:
    if f'href="{hero_base}.webp"' not in hero_preload.group(0) or f'src="{hero_base}.webp"' not in hero_image.group(0):
        fail("Homepage hero must preload WebP and render the phone.")
    if f'imagesrcset="{hero_srcset}"' not in hero_preload.group(0) or f'imagesizes="{hero_sizes}"' not in hero_preload.group(0):
        fail("Homepage hero preload must match the responsive WebP source set and sizes.")
    if f'srcset="{hero_srcset}"' not in hero_picture.group(0) or f'sizes="{hero_sizes}"' not in hero_picture.group(0):
        fail("Homepage hero picture must offer 640w and full-size WebP variants.")
    if 'width="1086"' not in hero_image.group(0) or 'height="1448"' not in hero_image.group(0):
        fail("Homepage hero must declare intrinsic dimensions to reduce layout shift.")
    if 'fetchpriority="high"' not in hero_preload.group(0) or 'fetchpriority="high"' not in hero_image.group(0):
        fail("Homepage hero preload and image must both use high fetch priority.")
    if "elevenlabsusercontent.com/database/workspace/" in homepage:
        fail("Homepage must not depend on expiring signed image URLs.")

# Homepage structured data must identify the actual trainer and link the website creator.
if '"@type":"Person"' not in homepage or '"name":"Саша Романов"' not in homepage or '"creator":{"@id":"https://wwwsasharomanov2026-png.github.io/fitness-courses/#person"}' not in homepage:
    fail("SEO: homepage structured data must identify Sasha Romanov as the website creator.")

# Public program pages explain how to execute the prescribed plan safely and consistently.
for program_path in ("programs/fat/index.html", "programs/mass/index.html", "programs/start/index.html", "programs/strength/index.html"):
    program_file = ROOT / program_path
    program_html = program_file.read_text(encoding="utf-8")
    if '<h2>Как работать с планом</h2>' not in program_html:
        fail(f"Program guidance: {program_path} must explain how to execute the plan.")
    for guidance in ("общей разминки", "RIR 3", "верхняя граница", "время отдыха", "остановить тренировку"):
        if guidance not in program_html:
            fail(f"Program guidance: {program_path} is missing {guidance!r}.")

# Each public program page should identify the same trainer as its author.
for program_path in ("programs/fat/index.html", "programs/mass/index.html", "programs/start/index.html", "programs/strength/index.html"):
    program_file = ROOT / program_path
    if not program_file.is_file() or '"author":{"@id":"https://wwwsasharomanov2026-png.github.io/fitness-courses/#person"}' not in program_file.read_text(encoding="utf-8"):
        fail(f"SEO: {program_path} must link its author to the trainer person entity.")

# A shared reading layer must load last on every public surface and remain available offline.
readability_css = ROOT / "readability.css"
if not readability_css.is_file():
    fail("Shared responsive readability stylesheet is missing.")
else:
    readability_source = readability_css.read_text(encoding="utf-8")
    for fragment, label in (
        ("text-wrap:balance", "balanced heading wrapping"),
        ("overflow-wrap:anywhere", "long-text overflow protection"),
        ("font-size:max(12px,.78em)", "minimum readable size for secondary labels"),
        (".exercise-page-header-inner", "exercise page header wrapping"),
        ("min-width:0", "flex/grid overflow protection"),
        ("@media(max-width:760px)", "tablet/mobile reading adjustments"),
        ("@media(max-width:430px)", "small-screen reading adjustments"),
        ("prefers-reduced-motion:reduce", "reduced-motion support"),
    ):
        if fragment not in readability_source:
            fail(f"Shared readability stylesheet is missing {label}.")
for page_path in (
    "index.html", "exercise.html",
    "programs/fat/index.html", "programs/mass/index.html",
    "programs/start/index.html", "programs/strength/index.html",
    "terms.html", "privacy.html",
):
    page_source = (ROOT / page_path).read_text(encoding="utf-8")
    required_styles = {
        "index.html": "home-visual-system.min.css?v=",
        "exercise.html": "exercise-visual-system.css?v=",
        "programs/fat/index.html": "program-visual-system.css?v=",
        "programs/mass/index.html": "program-visual-system.css?v=",
        "programs/start/index.html": "program-visual-system.css?v=",
        "programs/strength/index.html": "program-visual-system.css?v=",
    }
    required_style = required_styles.get(page_path, "readability.css?v=")
    if required_style not in page_source:
        fail(f"{page_path} must load its shared responsive stylesheet with a cache-busted version.")

# Payment copy must match the currently supported Belarus-only manual flow.
homepage_payment_source = (ROOT / "index.html").read_text(encoding="utf-8")
if "Белорусские рубли (BYN)" not in homepage_payment_source:
    fail("Homepage must state the current BYN payment currency.")
if "российские рубли (RUB)" in homepage_payment_source:
    fail("Homepage must not advertise RUB payment before that option is enabled.")

# The homepage hero and About portrait keep their correct PNG fallbacks and generated WebP assets.
trainer_homepage_source = (ROOT / "index.html").read_text(encoding="utf-8")
hero_png = ROOT / "assets/3F1897C3-EDB1-4762-A595-9F7E46CA180E.png"
hero_webp = ROOT / "assets/3F1897C3-EDB1-4762-A595-9F7E46CA180E.webp"
hero_webp_768 = ROOT / "assets/3F1897C3-EDB1-4762-A595-9F7E46CA180E-768.webp"
hero_webp_1152 = ROOT / "assets/3F1897C3-EDB1-4762-A595-9F7E46CA180E-1152.webp"
trainer_png = ROOT / "IMG_0042.png"
trainer_webp = ROOT / "IMG_0042.webp"
optimizer_script = ROOT / "scripts/optimize_images.py"
css_source = ROOT / "home-visual-system.css"
css_minified = ROOT / "home-visual-system.min.css"
css_minifier_script = ROOT / "scripts/minify_home_css.mjs"
if not css_source.is_file() or not css_minified.is_file():
    fail("Homepage source and generated minified stylesheets must both be present in the site build.")
elif css_minified.stat().st_size >= css_source.stat().st_size:
    fail("Homepage production stylesheet must be smaller than its readable source bundle.")
if not css_minifier_script.is_file():
    fail("Homepage CSS minifier script is missing.")
for label, source, output in (
    ("Homepage hero", hero_png, hero_webp),
    ("About portrait", trainer_png, trainer_webp),
):
    if not source.is_file() or not output.is_file():
        fail(f"{label} must ship its original PNG and generated WebP.")
    elif output.stat().st_size >= source.stat().st_size:
        fail(f"{label} WebP must be smaller than its original PNG.")
for width, variant in ((768, hero_webp_768), (1152, hero_webp_1152)):
    if not variant.is_file():
        fail(f"Homepage hero {width}w WebP variant is missing.")
    elif hero_webp.is_file() and variant.stat().st_size >= hero_webp.stat().st_size:
        fail(f"Homepage hero {width}w WebP variant must be smaller than the full-size WebP.")
if not optimizer_script.is_file():
    fail("Homepage and trainer WebP build script is missing.")
if '<picture class="trainer-picture"><source type="image/webp" srcset="assets/trainer-form.webp">' not in trainer_homepage_source:
    fail("About portrait must prefer its generated WebP image.")
if 'src="./assets/3F1897C3-EDB1-4762-A595-9F7E46CA180E.png"' not in trainer_homepage_source:
    fail("About portrait must retain the original PNG fallback.")
for workflow_path in (".github/workflows/site-quality.yml", ".github/workflows/pages.yml"):
    workflow_file = ROOT / workflow_path
    workflow_source = workflow_file.read_text(encoding="utf-8") if workflow_file.is_file() else ""
    if "python scripts/optimize_images.py" not in workflow_source:
        fail(f"{workflow_path} must generate WebP images before checking or deploying the site.")
    if "node scripts/minify_home_css.mjs" not in workflow_source:
        fail(f"{workflow_path} must generate the minified homepage stylesheet before checking or deploying the site.")

# Public program pages must explain their own four-week training progression.
program_cycle_expectations = {
    "fat": ("Как меняется нагрузка за 4 недели", "Кардио выполняй в разговорном темпе.", "средние значения веса, талию"),
    "mass": ("Как выстроена прогрессия для набора массы", "не добавляй упражнения самостоятельно", "двойную прогрессию"),
    "start": ("Первые четыре недели — спокойно и последовательно", "запаса 3–4 повтора", "Пропущенную тренировку не компенсируй двойной"),
    "strength": ("Четыре недели силовой работы и восстановления", "отдыхай 2–3,5 минуты", "без тестирования максимума"),
}
for slug, expected_texts in program_cycle_expectations.items():
    page_path = ROOT / "programs" / slug / "index.html"
    if not page_path.is_file():
        fail(f"Program cycle page is missing: {slug}.")
        continue
    page = page_path.read_text(encoding="utf-8")
    cycle_start = page.find('<div class="cycle-track"')
    cycle_end = page.find("</div>" + chr(10) + ' <div class="cycle-foot">', cycle_start)
    if cycle_start < 0 or cycle_end < 0:
        fail(f"Program cycle section is missing or malformed: {slug}.")
        continue
    cycle = page[cycle_start:cycle_end]
    if cycle.count('<article class="cycle-step">') != 4:
        fail(f"Program cycle must show exactly four weekly stages: {slug}.")
    for expected in expected_texts:
        if expected not in page:
            fail(f"Program cycle for {slug} is missing its goal-specific guidance: {expected!r}.")
    if "Освоиться с планом, вспомнить технику и подобрать комфортную рабочую нагрузку." in cycle:
        fail(f"Program cycle for {slug} still uses generic repeated weekly copy.")


# A service worker must only remove caches owned by this application.
service_worker_path = ROOT / "sw.js"
if not service_worker_path.is_file():
    fail("sw.js is missing.")
else:
    service_worker = service_worker_path.read_text(encoding="utf-8")
    if not re.search(r'const CACHE_NAME = "sasha-form-shell-v\d+";', service_worker):
        fail("Service worker cache version must use the app-owned versioned namespace.")
    if 'key.startsWith("sasha-form-shell-") && key !== CACHE_NAME' not in service_worker:
        fail("Service worker must only delete older caches owned by this app.")
    if 'keys.filter(key => key !== CACHE_NAME)' in service_worker:
        fail("Service worker must not delete unrelated origin caches.")
    if 'requestUrl.pathname.startsWith(APP_SCOPE.pathname)' not in service_worker:
        fail("Service worker must only intercept requests inside its app scope.")
    for offline_asset in (
        '"./home-visual-system.min.css?v=2"',
        '"./IMG_0042.webp"',
        '"./IMG_0042.png"',
        '"./exercise-visual-system.css?v=1"',
        '"./readability.css?v=3"',
        '"./navigation-polish.js?v=2"',
        '"./mentorship-polish.css?v=1"',
        '"./program-visual-system.css?v=1"',
    ):
        if offline_asset not in service_worker:
            fail(f"Service worker offline shell must precache {offline_asset}.")
    if 'caches.open(CACHE_NAME).then(cache =>' not in service_worker:
        fail("Service worker offline lookups must use this app's cache only.")
    if "const APP_SHELL_URLS = new Set(APP_SHELL.map(path => new URL(path, self.location.href).href));" not in service_worker:
        fail("Service worker must identify exact precached app-shell asset URLs.")
    if "if (!isDocument && APP_SHELL_URLS.has(request.url))" not in service_worker:
        fail("Service worker must use cache-first only for exact app-shell assets.")
    if 'const isDocument = request.mode === "navigate" || request.destination === "document";' not in service_worker:
        fail("Service worker must keep HTML navigations network-first.")
    if 'caches.match(event.request)' in service_worker or 'caches.match("./")' in service_worker:
        fail("Service worker must not search unrelated origin caches.")



# Check every standalone JavaScript asset, not only scripts embedded in HTML.
node = shutil.which("node")
if not node:
    fail("Node.js is required for JavaScript asset syntax checks.")
else:
    javascript_assets = sorted(path for path in ROOT.rglob("*") if path.is_file() and path.suffix in {".js", ".mjs"} and "node_modules" not in path.parts and ".git" not in path.parts)
    for path in javascript_assets:
        result = subprocess.run(
            [node, "--check", str(path)],
            capture_output=True,
            text=True,
            check=False,
        )
        if result.returncode:
            details = (result.stderr or result.stdout).strip()
            fail(f"{path.relative_to(ROOT)} syntax check failed: {details}")


# Scan tracked text/configuration sources, not only browser assets. Exclude this
# checker because it necessarily contains the detection patterns themselves.
text_extensions = {
    ".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".md",
    ".sql", ".toml", ".yml", ".yaml", ".txt", ".py", ".sh", ".ps1", ".xml",
}
secret_patterns = [
    (re.compile(r"sb_secret_[A-Za-z0-9_-]{16,}"), "Supabase secret API key"),
    (re.compile(r"(?i)(?:SUPABASE_)?SERVICE_ROLE_KEY\s*[:=]\s*[\"']?[A-Za-z0-9._-]{20,}"), "service-role key assignment"),
    (re.compile(r"\b\d{8,10}:[A-Za-z0-9_-]{30,}\b"), "Telegram bot token"),
    (re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}\b"), "GitHub access token"),
    (re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"), "private key"),
]
jwt_pattern = re.compile(r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b")
for path in sorted(ROOT.rglob("*")):
    if not path.is_file() or path == Path(__file__) or ".git" in path.parts:
        continue
    if path.suffix.lower() not in text_extensions:
        continue
    try:
        source = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        continue
    relative = path.relative_to(ROOT)
    for pattern, label in secret_patterns:
        if pattern.search(source):
            fail(f"{relative} contains a possible {label}.")
    for token in jwt_pattern.findall(source):
        try:
            payload_part = token.split(".")[1]
            payload_part += "=" * (-len(payload_part) % 4)
            payload = json.loads(base64.urlsafe_b64decode(payload_part))
        except (ValueError, json.JSONDecodeError):
            continue
        if isinstance(payload, dict) and payload.get("role") == "service_role":
            fail(f"{relative} contains a Supabase service-role JWT.")

# Diary dashboard labels must stay readable after legacy mobile overrides.
for fragment, label in (
    ("#progress .history-stats span", "history statistic labels"),
    ("#progress .diary-chart-item small", "diary chart labels"),
    ("#progress .diary-stat-detail", "secondary diary statistic labels"),
    ("font-size:11px", "mobile diary label minimum"),
):
    if fragment not in readability_css.read_text(encoding="utf-8"):
        fail(f"Diary readability rule is missing {label}: {fragment!r}.")


# Exercise progress compares the latest two sessions that actually contain a working weight.
progress_trend_source = (ROOT / "index.html").read_text(encoding="utf-8")
for fragment, label in (
    ("const weightedSessions=visibleHistory.filter(item=>item.topSet);", "weighted-session filtering"),
    ("const previousWeighted=weightedSessions[weightedSessions.length-2]||null;", "previous weighted-session lookup"),
    ("latestWeighted&&previousWeighted", "comparison only when two weighted sessions exist"),
    ("В последней тренировке вес не указан.", "clear note when latest session has no recorded weight"),
    ("следующая запись позволит сравнить динамику", "first weighted session guidance"),
):
    if fragment not in progress_trend_source:
        fail(f"Exercise progress comparison is missing {label}: {fragment!r}.")

# Workout history entries must remain compact and scannable on small screens.
training_diary_css = (ROOT / "training-diary-polish.css").read_text(encoding="utf-8") + (ROOT / "workout-session-focus.css").read_text(encoding="utf-8") + (ROOT / "diary-mobile-workspace.css").read_text(encoding="utf-8")
for fragment, label in (
    ("#workoutDiary .diary-entry{", "compact workout history card"),
    ("#workoutDiary .diary-exercise-group", "exercise grouping"),
    ("#workoutDiary .diary-set-entry", "at-a-glance working set rows"),
    ("[data-edit-diary]", "saved set edit action"),
    ("[data-edit-diary-group]", "whole-exercise edit action"),
    (".diary-edit-status", "saved set edit mode guidance"),
    ("grid-template-columns:minmax(0,1fr) auto auto", "responsive set summary layout"),
    ("grid-template-columns:minmax(0,1fr) auto auto auto", "four-column saved set actions"),
    ("[data-delete-diary]{grid-column:3;grid-row:2}", "small-screen delete action placement"),
    ("@media(max-width:520px)", "mobile workout history layout"),
    ("font-variant-numeric:tabular-nums", "aligned working weight values"),
    ("#workoutDiary .diary-entry.is-complete-workout", "distinct completed workout card"),
    ("#workoutDiary .diary-entry-summary", "completed workout summary metrics"),
    ("@media(max-width:380px)", "compact phone workout summary"),
):
    if fragment not in training_diary_css:
        fail(f"Workout history styling is missing {label}: {fragment!r}.")

# Exercise library search and filters must work together and offer a reset on empty results.
exercise_home_html = (ROOT / "index.html").read_text(encoding="utf-8")
if 'class="diary-entry-summary"' not in exercise_home_html or "diary-entry-volume-note" not in exercise_home_html or "workoutRows.reduce((sum,row)=>sum+Math.max(1,Number(row.sets)||1),0)" not in exercise_home_html:
    fail("Workout history: completed workout summary metrics or set totals are missing.")
exercise_library_start = exercise_home_html.find('function renderExerciseLibrary(query="")')
exercise_library_end = exercise_home_html.find("const programGuides={", exercise_library_start)
if exercise_library_start < 0 or exercise_library_end < 0:
    fail("Exercise library: search and filter renderer could not be located.")
else:
    exercise_library_logic = exercise_home_html[exercise_library_start:exercise_library_end]
    if 'if(q&&activeExerciseMuscle!=="all")' in exercise_library_logic:
        fail("Exercise library: typing a query must not silently clear the selected muscle filter.")
    if "data-clear-exercise-search" not in exercise_library_logic:
        fail("Exercise library: empty results must offer a reset for search and filters.")
    if 'activeExerciseMuscle="all"' not in exercise_library_logic:
        fail("Exercise library: reset action must restore the all-muscles filter.")
    for fragment, label in (
        ('id="exerciseSearchClear"', "dedicated clear-search control"),
        ('aria-pressed="true"', "initial accessible active filter state"),
        ('setAttribute("aria-pressed",String(active))', "accessible filter state updates"),
        ('function resetExerciseLibrary()', "single reset path for search and filters"),
    ):
        if fragment not in exercise_home_html:
            fail(f"Exercise library: missing {label}.")
    if "exerciseSearchClear.addEventListener(\"click\"" not in exercise_library_logic:
        fail("Exercise library: clear-search control must have a working handler.")
    if "Найдено: " not in exercise_library_logic:
        fail("Exercise library: filtered result count must be explicit.")
    library_visual = (ROOT / "site-visual-continuation.css").read_text(encoding="utf-8")
    for fragment, label in (
        ("#exercise-library .exercise-search-clear", "clear-search control styling"),
        ('[aria-pressed="true"]', "visible active filter state"),
        ("overscroll-behavior-x:contain", "touch-friendly horizontal filter scrolling"),
        ("prefers-reduced-motion:reduce", "reduced-motion support"),
    ):
        if fragment not in library_visual:
            fail(f"Exercise library styling is missing {label}.")

# Exercise library adaptation guidance must have visible card styling too.
library_css = (ROOT / "site-visual-continuation.css").read_text(encoding="utf-8")
for fragment, label in (
    ("#exercise-library .exercise-instructions .exercise-adaptation-tip", "library adaptation cards"),
    ("#exercise-library .exercise-instructions .exercise-adaptation-tip .exercise-detail-label", "library adaptation labels"),
):
    if fragment not in library_css:
        fail(f"Exercise library adaptation styling is missing {label}: {fragment!r}.")

# Exercise adaptation guidance must be present and responsive on the detail page.
exercise_page_html = (ROOT / "exercise.html").read_text(encoding="utf-8")
exercise_page_js = (ROOT / "exercise-page.js").read_text(encoding="utf-8")
exercise_page_css = (ROOT / "exercise-page-visual.css").read_text(encoding="utf-8")
for fragment, label in (
    ("exercise-page-visual.css", "exercise detail stylesheet link"),
    ("exercise-page-adaptation-grid", "two-card adaptation layout"),
    ("Если нет оборудования", "equipment substitution label"),
):
    source = exercise_page_html + exercise_page_js
    if fragment not in source:
        fail(f"Exercise adaptation UI is missing {label}: {fragment!r}.")
for fragment, label in (
    (".exercise-page-adaptation-card", "adaptation card styling"),
    ("@media(max-width:600px)", "mobile adaptation layout"),
    ("grid-template-columns:1fr", "single-column mobile cards"),
):
    if fragment not in exercise_page_css:
        fail(f"Exercise adaptation CSS is missing {label}: {fragment!r}.")


# Cinematic depth layer must remain lightweight, responsive, and accessible.
depth_home = (ROOT / "index.html").read_text(encoding="utf-8")
depth_css = (ROOT / "site-visual-continuation.css").read_text(encoding="utf-8")
depth_motion = (ROOT / "motion.js").read_text(encoding="utf-8")
for fragment, label in (
    ("site-visual-continuation.css?v=20261227-4", "versioned depth stylesheet"),
    ("motion.js?v=7", "versioned pointer motion script"),
):
    if fragment not in depth_home:
        fail(f"3D visual layer is missing {label}.")
for fragment, label in (
    (".art.form-hero-preview::after", "layered hero depth ring"),
    ("@keyframes formDepthEnter", "depth-based screen transition"),
    (".depth-tilt.is-depth-active", "interactive card tilt state"),
    ("prefers-reduced-motion:reduce", "reduced-motion fallback"),
    ("@media(max-width:700px)", "mobile depth adjustments"),
):
    if fragment not in depth_css:
        fail(f"3D visual styling is missing {label}.")
for fragment, label in (
    ('(hover: hover) and (pointer: fine)', "desktop pointer-only activation"),
    ('(prefers-reduced-motion: reduce)', "reduced-motion detection"),
    ('pointerleave', "pointer reset behavior"),
    ('requestAnimationFrame', "frame-scheduled motion updates"),
):
    if fragment not in depth_motion:
        fail(f"3D motion script is missing {label}.")


# The homepage's deeper dashboard and nutrition layer must remain linked and accessible.
visual_chapter = ROOT / "visual-depth-chapter.css"
if not visual_chapter.is_file():
    fail("Homepage dashboard depth stylesheet must be present.")
else:
    visual_chapter_source = visual_chapter.read_text(encoding="utf-8")
    for fragment, label in (
        (".progress-overview-card", "progress dashboard depth"),
        (".account-flow-step", "account flow depth"),
        (".supplement-card", "nutrition supplement depth"),
        (".weekly-average-grid", "weekly nutrition metrics depth"),
        ("prefers-reduced-motion:reduce", "reduced-motion fallback"),
    ):
        if fragment not in visual_chapter_source:
            fail(f"Homepage visual depth stylesheet is missing {label}.")


# The diary and its descendants must be skipped before pointer tilt is attached.
diary_guard = depth_motion.find('if (card.closest("#workoutDiary") || card.dataset.depthReady === "true") return;')
if not 0 <= diary_guard < depth_motion.find('card.classList.add("depth-tilt")'):
    fail("Pointer tilt must exclude #workoutDiary and its descendants.")

for fragment, label in (
    ('".account-flow-step"', "account step reveal"),
    ('".nutrition-form"', "nutrition calculator reveal"),
    ('".exercise-filters"', "exercise filter reveal"),
):
    if fragment not in depth_motion:
        fail(f"Motion script is missing {label}.")
for fragment, label in (
    ("main>section:not(.hero)::after", "layered section separators"),
    ("#account .account-flow-step", "depth-styled account steps"),
    ("#workoutDiary .diary-entry", "training diary visual hierarchy"),
):
    if fragment not in depth_css:
        fail(f"Visual system is missing {label}.")


# Navigation transitions must remain responsive, accessible, and linked from the homepage.
navigation_chapter = ROOT / "visual-navigation-chapter.css"
if not navigation_chapter.is_file():
    fail("Navigation transition stylesheet must be present.")
else:
    navigation_source = navigation_chapter.read_text(encoding="utf-8")
    for fragment, label in (
        ("formCinematicScreenEnter", "cinematic screen transition"),
        ("#siteNav a.active::after", "desktop active navigation indicator"),
        (".mobile-app-nav a.active", "mobile active navigation state"),
        ("prefers-reduced-motion:reduce", "reduced-motion fallback"),
        ("@media(max-width:700px)", "mobile transition timing"),
    ):
        if fragment not in navigation_source:
            fail(f"Navigation transition stylesheet is missing {label}.")
if "visual-navigation-chapter.css?v=20261227-1" not in depth_home:
    fail("Homepage is missing the versioned navigation transition stylesheet.")


# Program catalogue and workout workspace visual layer: responsive and accessible.
workspace_css = ROOT / "program-workspace-chapter.css"
if not workspace_css.is_file():
    fail("Program/workout workspace stylesheet must be present.")
else:
    workspace_source = workspace_css.read_text(encoding="utf-8")
    for fragment, label in (
        ("#cards .program-card", "program card styling"),
        ("#cards .program-includes[open]", "expandable program inclusions"),
        ("#programFinder .finder-option[aria-pressed=true]", "selected program finder option"),
        ("#progressOverview .progress-overview-card", "progress metric cards"),
        ("#progress .workout-calendar-day:focus-visible", "keyboard-accessible workout calendar"),
        ("#workoutDiary .diary-session-panel", "active workout session panel"),
        ("@media(max-width:700px)", "mobile workspace layout"),
        ("prefers-reduced-motion:reduce", "reduced-motion fallback"),
    ):
        if fragment not in workspace_source:
            fail(f"Program/workout workspace stylesheet is missing {label}.")
if "program-workspace-chapter.css?v=20261227-1" not in depth_home:
    fail("Homepage is missing the versioned program/workout workspace stylesheet.")
for fragment, label in (
    ('id="cards"', "program catalogue"),
    ('id="programFinder"', "program finder"),
    ('id="progressOverview"', "progress overview"),
    ('id="workoutDiary"', "workout diary"),
):
    if fragment not in depth_home:
        fail(f"Homepage is missing the {label} anchor.")


# Focused workout-session controls remain visible, responsive, and keyboard accessible.
session_css = ROOT / "workout-session-focus.css"
if not session_css.is_file():
    fail("Workout session focus stylesheet must be present.")
else:
    session_source = session_css.read_text(encoding="utf-8")
    for fragment, label in (
        ("#workoutDiary .diary-session-panel", "active session panel"),
        ("#workoutDiary .diary-session-panel.is-restored", "restored active session visual state"),
        ("#workoutDiary .diary-set-row:focus-within", "focused set row"),
        ("#workoutDiary .diary-rest strong", "rest timer display"),
        ("#workoutDiary #diarySaveBtn", "save exercise action"),
        (":focus-visible", "keyboard focus state"),
        ("@media(max-width:520px)", "small-screen session layout"),
        ("prefers-reduced-motion:reduce", "reduced-motion fallback"),
    ):
        if fragment not in session_source:
            fail(f"Workout session stylesheet is missing {label}.")
if "workout-session-focus.css?v=20261228-1" not in depth_home:
    fail("Homepage is missing the versioned workout session stylesheet.")
for fragment, label in (
    ('id="diarySessionPanel"', "active workout session controls"),
    ('id="diarySetRows"', "editable set rows"),
    ('id="diaryRestDisplay"', "rest timer"),
    ('id="diarySaveBtn"', "save exercise control"),
):
    if fragment not in depth_home:
        fail(f"Workout diary is missing {label}.")


# Program exercises can be selected from the purchased four-week plan and copied into the diary.
plan_css = ROOT / "diary-plan-import.css"
if not plan_css.is_file():
    fail("Program-to-diary picker stylesheet must be present.")
else:
    plan_source = plan_css.read_text(encoding="utf-8")
    for fragment, label in (
        ("#workoutDiary .diary-plan-import", "plan import panel"),
        ("#workoutDiary .diary-plan-controls[hidden]", "hidden controls state"),
        ("#workoutDiary .diary-day-workspace", "guided day checklist panel"),
        ("#workoutDiary .diary-day-exercise.is-complete", "completed exercise state"),
        ("#workoutDiary .diary-day-progress-track", "day progress indicator"),
        ("@media(max-width:520px)", "mobile plan picker layout"),
        ("prefers-reduced-motion:reduce", "reduced-motion fallback"),
    ):
        if fragment not in plan_source:
            fail(f"Program-to-diary stylesheet is missing {label}.")
if "diary-plan-import.css?v=20261227-2" not in depth_home:
    fail("Homepage is missing the versioned program-to-diary stylesheet.")
for fragment, label in (
    ('id="diaryPlanImport"', "program plan import panel"),
    ('id="diaryLoadPlan"', "plan loading action"),
    ('id="diaryPlanWeek"', "week selector"),
    ('id="diaryPlanDay"', "training day selector"),
    ('id="diaryPlanExercise"', "exercise selector"),
    ('id="diaryApplyPlanExercise"', "apply exercise action"),
    ('id="diaryPlanStatus"', "plan import status"),
    ("function parseDiaryPlanWeek", "four-week plan parser"),
    ("function applyDiaryPlanExercise", "diary prefill handler"),
    ("currentRows.some(row=>row.querySelector", "protection for edited set values"),
    ('option[data-plan-rest="true"]', "exact plan rest option"),
    ('restSelect.value=String(exercise.rest)', "exact imported rest duration"),
    ('restSelect.querySelectorAll', "cleanup of previous imported rest option"),
    ('from("program_content")', "protected program content lookup"),
    ("diaryPlanCache.clear()", "account-scoped plan cache reset"),
    ('id="diaryDayWorkspace"', "guided full-day workout checklist"),
    ("function renderDiaryPlanDayWorkspace", "day checklist renderer"),
    ("const sessionRows=(workoutDiaryRows||[]).filter(row=>activeWorkoutSession&&row.workout_session_id===activeWorkoutSession.id);", "scope day checklist progress to the active workout session"),
    ("const consumedByName=new Map(),progress=day.exercises.map", "allocate saved sets independently when an exercise appears more than once in a day"),
    ("item.saved?item.saved+\" из \"+item.total+\" подходов записано\"", "show partial saved-set progress for each planned exercise"),
    ("data-diary-day-exercise", "day checklist exercise action"),
    ("renderDiaryPlanDayWorkspace();", "day checklist progress refresh"),
    ("const planQueue=activeWorkoutSession&&selectedPlanExercise?.name===exercise?", "only advance when saving an exercise selected from the active plan"),
    ("if(draftUnchanged&&planQueue&&activeWorkoutSession", "advance only after a confirmed save with an unchanged form and active session"),
    ("const nextIndex=planQueue.index+1,nextExercise=diaryPlanCurrent?.[planQueue.week]?.days?.[planQueue.day]?.exercises?.[nextIndex];", "select the next exercise from the same planned day"),
    ("Следующее по плану загружено в форму:", "tell the user when the next planned exercise is loaded"),
    ("Все упражнения выбранного дня пройдены.", "show completion state after the final planned exercise"),
):
    if fragment not in depth_home:
        fail(f"Program-to-diary import is missing {label}.")
for program_title in (
    "Функциональный тренинг",
    "Силовая программа для девушек",
):
    if program_title not in depth_home:
        fail(f"Workout diary program selector is missing {program_title}.")

# Mobile-first usability layer keeps navigation and primary touch targets comfortable.
mobile_css = ROOT / "mobile-usability-chapter.css"
if not mobile_css.is_file():
    fail("Mobile usability stylesheet must be present.")
else:
    mobile_source = mobile_css.read_text(encoding="utf-8")
    for fragment, label in (
        ("--form-touch:46px", "minimum touch target token"),
        ("env(safe-area-inset-bottom)", "safe-area spacing"),
        (".mobile-app-nav", "mobile bottom navigation"),
        ("grid-template-columns:repeat(6,minmax(0,1fr))", "six-destination mobile navigation"),
        ("#workoutDiary input", "large mobile diary inputs"),
        ("font-size:16px", "prevent mobile input zoom"),
        ("@media(max-width:380px)", "extra-small phone layout"),
        ("@media(hover:none) and (pointer:coarse)", "touch-device interaction fallback"),
        ("prefers-reduced-motion:reduce", "reduced-motion fallback"),
    ):
        if fragment not in mobile_source:
            fail(f"Mobile usability stylesheet is missing {label}.")
if "mobile-usability-chapter.css?v=20261228-2" not in depth_home:
    fail("Homepage is missing the versioned mobile usability stylesheet.")

# Account, nutrition and progress workspaces receive a dedicated responsive layout.
account_css = ROOT / "account-nutrition-progress-chapter.css"
if not account_css.is_file():
    fail("Account/nutrition/progress stylesheet must be present.")
else:
    account_source = account_css.read_text(encoding="utf-8")
    for fragment, label in (
        ("#client-area .client-grid", "account destination cards"),
        ("#account .account-flow", "account onboarding steps"),
        ("#nutrition .nutrition-layout", "nutrition calculator/result layout"),
        ("#nutrition .nutrition-form", "nutrition input grid"),
        ("#nutrition .macro-list", "macro result cards"),
        ("#progress .progress-overview-grid", "progress summary grid"),
        ("#progress .history-stats", "workout history statistics"),
        ("@media(max-width:700px)", "mobile-first screen layout"),
        ("@media(max-width:380px)", "compact phone layout"),
        ("prefers-reduced-motion:reduce", "reduced-motion fallback"),
    ):
        if fragment not in account_source:
            fail(f"Account/nutrition/progress stylesheet is missing {label}.")
if "account-nutrition-progress-chapter.css?v=20261228-2" not in depth_home:
    fail("Homepage is missing the versioned account/nutrition/progress stylesheet.")

# Workout diary gets a dedicated responsive layout for set entry and history actions.
diary_mobile_css = ROOT / "diary-mobile-workspace.css"
if not diary_mobile_css.is_file():
    fail("Workout diary mobile workspace stylesheet must be present.")
else:
    diary_mobile_source = diary_mobile_css.read_text(encoding="utf-8")
    for fragment, label in (
        ("#workoutDiary .diary-set-row", "set row layout"),
        ("grid-template-columns:34px minmax(0,1fr) minmax(0,1fr) 46px", "desktop set input columns"),
        ("#workoutDiary .diary-rest", "rest timer controls"),
        ("#workoutDiary .diary-set-entry", "history set actions"),
        ("#workoutDiary .diary-history-filters", "workout history filter panel"),
        ("#workoutDiary .diary-history-filters input", "search input styling"),
        ("#workoutDiary #diaryHistoryReset", "history filter reset control"),
        ("#workoutDiary .diary-compare-panel", "side-by-side exercise comparison panel"),
        ("#workoutDiary .diary-compare-grid", "previous and latest workout columns"),
        ("#workoutDiary .diary-compare-deltas", "exercise progress deltas"),
        ("#workoutDiary .diary-compare-delta.is-up", "positive comparison state"),
        ("#workoutDiary .diary-compare-delta.is-down", "negative comparison state"),
        ("#workoutDiary .diary-compare-delta.is-neutral", "neutral volume comparison state"),
        ("[data-edit-diary-group]", "group edit action"),
        ("min-height:46px", "comfortable touch targets"),
        ("@media(max-width:700px)", "mobile diary layout"),
        ("@media(max-width:380px)", "compact phone diary layout"),
        ("@media(hover:none) and (pointer:coarse)", "touch-device interaction fallback"),
        ("prefers-reduced-motion:reduce", "reduced-motion fallback"),
    ):
        if fragment not in diary_mobile_source:
            fail(f"Workout diary mobile stylesheet is missing {label}.")
if "diary-mobile-workspace.css?v=20261228-5" not in depth_home:
    fail("Homepage is missing the versioned workout diary mobile stylesheet.")
if all(f'id="{control}"' not in depth_home for control in ("diaryHistoryPeriod", "diaryHistorySearch", "diaryHistoryReset")):
    fail("Workout history period, exercise search, or reset controls are missing.")
for fragment, label in (
    ("const filteredWorkouts=[...workouts.values()].filter", "client-side history filtering"),
    ("const cutoffKey=[cutoff.getFullYear()", "local calendar date boundary"),
    ('document.getElementById("diaryHistorySearch").addEventListener("input",renderWorkoutDiary)', "live exercise search"),
    ('document.getElementById("diaryHistoryReset").addEventListener("click"', "history filter reset action"),
    ("const workoutMetric=(item)=>", "previous and latest workout metrics"),
    ("diary-compare-deltas", "exercise comparison progress deltas"),
    ("const deltaMetric=(label,value,unit,digits=1,neutral=false)", "direction-aware comparison labels"),
    ('value>0?"is-up":value<0?"is-down"', "positive and negative comparison states"),
    ('deltaMetric("Объём",deltaVolume,"кг",0,true)', "neutral volume comparison"),
    ("latestWeighted.estimate-previousWeighted.estimate", "estimated strength comparison"),
):
    if fragment not in depth_home:
        fail(f"Workout history is missing {label}.")


# Mobile navigation: anchored destinations must retain the correct active tab.
mobile_reviews_link = '<a href="#reviews" data-view="about" data-anchor="reviews"'
if mobile_reviews_link not in depth_home:
    fail("Mobile navigation: reviews tab is not connected to the About screen anchor.")
navigation_script = ROOT / "navigation-polish.js"
if navigation_script.is_file():
    navigation_logic = navigation_script.read_text(encoding="utf-8")
    for fragment, label in (
        ("const anchor=link.dataset.anchor||link.hash?.slice(1)||null;", "mobile anchor destination handling"),
        ("showScreen(link.dataset.view,true,anchor);", "anchor-aware screen navigation"),
        ('target.scrollIntoView({block:"start",behavior:"instant"})', "direct scroll to the selected anchored destination"),
    ):
        if fragment not in navigation_logic:
            fail(f"Mobile navigation: missing {label}.")
mobile_nav_css = ROOT / "mobile-usability-chapter.css"
if mobile_nav_css.is_file():
    mobile_nav_source = mobile_nav_css.read_text(encoding="utf-8")
    for fragment, label in (
        ('.mobile-app-nav a[aria-current="page"]', "accessible active destination styling"),
        (".mobile-app-nav a:focus-visible", "keyboard focus visibility"),
    ):
        if fragment not in mobile_nav_source:
            fail(f"Mobile navigation: missing {label}.")
if "mobile-usability-chapter.css?v=20261228-2" not in depth_home:
    fail("Homepage is missing the refreshed mobile navigation stylesheet version.")


# Mobile header keeps the brand visible while social shortcuts stay on one swipeable row.
mobile_header_css = ROOT / "mobile-header-refinement.css"
if not mobile_header_css.is_file():
    fail("Compact mobile header stylesheet must be present.")
else:
    mobile_header_source = mobile_header_css.read_text(encoding="utf-8")
    for fragment, label in (
        ("#top .nav", "stable mobile brand row"),
        ("#top .header-socials-mobile", "mobile social shortcut row"),
        ("flex-wrap:nowrap!important", "single-line social shortcuts"),
        ("overflow-x:auto", "horizontal swipe access on narrow phones"),
        ("scrollbar-width:none", "clean horizontal shortcut rail"),
        ("env(safe-area-inset-top)", "top safe-area spacing"),
        ("@media(max-width:380px)", "compact narrow-phone sizing"),
        ("prefers-reduced-motion:reduce", "reduced-motion support"),
    ):
        if fragment not in mobile_header_source:
            fail(f"Mobile header stylesheet is missing {label}.")
if "mobile-header-refinement.css?v=20261228-1" not in homepage:
    fail("Homepage must load the versioned compact mobile header stylesheet.")
for fragment, label in (
    ('id="top"', "sticky header root"),
    ('header-socials-mobile', "mobile social shortcuts"),
    ('href="https://t.me/sanya_up"', "Telegram shortcut"),
    ('href="https://www.instagram.com/sasha_newup/"', "Instagram shortcut"),
    ('href="https://wa.me/375256302262"', "WhatsApp shortcut"),
):
    if fragment not in homepage:
        fail(f"Mobile header markup is missing {label}.")


# Mobile program cards keep price and primary action visible without excessive vertical height.
program_mobile_css = ROOT / "program-catalog-mobile-refinement.css"
if not program_mobile_css.is_file():
    fail("Mobile program catalogue stylesheet must be present.")
else:
    program_mobile_source = program_mobile_css.read_text(encoding="utf-8")
    for fragment, label in (
        ("#cards .program-card-bottom", "compact purchase area"),
        ("grid-template-columns:minmax(0,1fr)", "single-column mobile catalogue"),
        ("flex-direction:column", "stacked price, terms and CTA"),
        ("#cards .program-includes summary:focus-visible", "keyboard focus for program details"),
        ("#programFinder .finder-option[aria-pressed=true]", "visible selected finder option"),
        ("@media(max-width:360px)", "extra-narrow phone layout"),
        ("prefers-reduced-motion:reduce", "reduced-motion support"),
    ):
        if fragment not in program_mobile_source:
            fail(f"Mobile program catalogue stylesheet is missing {label}.")
if "program-catalog-mobile-refinement.css?v=20261229-1" not in homepage:
    fail("Homepage must load the versioned mobile program catalogue stylesheet.")


if failures:
    print(f"\nSite checks failed: {failures} issue(s).")
    sys.exit(1)

print(f"Site checks passed: {len(parsed)} HTML pages, local links, inline JavaScript syntax, and repository-wide secret scan.")
