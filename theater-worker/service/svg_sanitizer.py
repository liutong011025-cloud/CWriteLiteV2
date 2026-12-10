"""Strict XML/SVG security sanitizer for AI-generated declarative stage props.

Blocks XXE/DTD/entities, <script>, <foreignObject>, <style>, <iframe>, <a>, <image>, <use>,
all on* event handlers, javascript:/data: URIs, and external url(...) references.
"""
from __future__ import annotations

import re
import xml.etree.ElementTree as ET

ALLOWED_TAGS: frozenset[str] = frozenset(
    {
        "svg",
        "g",
        "path",
        "circle",
        "ellipse",
        "rect",
        "polygon",
        "polyline",
        "line",
        "defs",
        "linearGradient",
        "radialGradient",
        "stop",
    }
)

ALLOWED_ATTRS: frozenset[str] = frozenset(
    {
        "xmlns",
        "viewBox",
        "width",
        "height",
        "id",
        "d",
        "cx",
        "cy",
        "r",
        "rx",
        "ry",
        "x",
        "y",
        "x1",
        "y1",
        "x2",
        "y2",
        "fx",
        "fy",
        "points",
        "fill",
        "fill-opacity",
        "fill-rule",
        "stroke",
        "stroke-width",
        "stroke-opacity",
        "stroke-linecap",
        "stroke-linejoin",
        "stroke-dasharray",
        "opacity",
        "transform",
        "offset",
        "stop-color",
        "stop-opacity",
        "gradientUnits",
        "gradientTransform",
    }
)

_FORBIDDEN_ENTITY_RE = re.compile(r"<!\s*(DOCTYPE|ENTITY)\b", re.IGNORECASE)
_UNSAFE_URI_RE = re.compile(r"(javascript|vbscript|data|https?|file)\s*:", re.IGNORECASE)
_URL_FUNC_RE = re.compile(r"url\s*\(([^)]+)\)", re.IGNORECASE)
_LOCAL_ID_REF_RE = re.compile(r"^['\"]?#[A-Za-z_][A-Za-z0-9_-]*['\"]?$")
_SAFE_ID_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_-]{0,48}$")


def _local_tag(tag: str) -> str:
    if "}" in tag:
        return tag.split("}", 1)[1]
    return tag


def _sanitize_attr_value(name: str, value: str) -> str | None:
    val = (value or "").strip()
    if not val or len(val) > 4096:
        return None
    if _UNSAFE_URI_RE.search(val):
        return None
    if "//" in val:
        return None
    if name == "id" and not _SAFE_ID_RE.match(val):
        return None
    # Check any url(...) references — only local #id gradient refs permitted
    for m in _URL_FUNC_RE.finditer(val):
        inner = m.group(1).strip()
        if not _LOCAL_ID_REF_RE.match(inner):
            return None
    return val


def _clean_element(elem: ET.Element, depth: int = 0) -> ET.Element | None:
    if depth > 12:
        return None
    tag = _local_tag(elem.tag)
    if tag not in ALLOWED_TAGS:
        return None

    clean = ET.Element(tag)
    for raw_k, raw_v in elem.attrib.items():
        k = _local_tag(raw_k)
        k_lower = k.lower()
        # Reject all event handlers, href/xlink:href, and inline style attributes
        if k_lower.startswith("on"):
            continue
        if k_lower in ("href", "xlink:href", "style", "src"):
            continue
        if k not in ALLOWED_ATTRS:
            continue
        safe_v = _sanitize_attr_value(k, raw_v)
        if safe_v is not None:
            clean.set(k, safe_v)

    for child in list(elem):
        cleaned_child = _clean_element(child, depth + 1)
        if cleaned_child is not None:
            clean.append(cleaned_child)
    return clean


def sanitize_svg(svg_text: str) -> str | None:
    """Parse and sanitize an inline SVG snippet. Returns safe XML string or None if invalid/empty."""
    if not svg_text or not isinstance(svg_text, str):
        return None
    raw = svg_text.strip()
    if len(raw) > 24_000:
        return None
    # Defend against XXE / billion-laughs DTDs before parsing
    if _FORBIDDEN_ENTITY_RE.search(raw):
        return None

    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return None

    if _local_tag(root.tag) != "svg":
        return None

    clean_root = _clean_element(root, depth=0)
    if clean_root is None or len(list(clean_root)) == 0:
        return None

    clean_root.set("xmlns", "http://www.w3.org/2000/svg")
    if "viewBox" not in clean_root.attrib:
        clean_root.set("viewBox", "0 0 200 200")
    # Remove fixed width/height pixel locks so CSS container scales cleanly
    clean_root.attrib.pop("width", None)
    clean_root.attrib.pop("height", None)

    return ET.tostring(clean_root, encoding="unicode")
