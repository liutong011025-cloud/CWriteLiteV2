"""Read-only extractor for CWriteLite PostgreSQL COPY dumps -> StoryInput."""
from __future__ import annotations

import json
import pathlib
import re
from typing import Any

from .config import DEFAULT_SQL_PATH
from .schemas import CharacterInput, DramaInput, DramaSceneInput, MindmapInput, MindmapNode, StoryInput

_PG_ESCAPE_MAP = {
    "b": "\b",
    "f": "\f",
    "n": "\n",
    "r": "\r",
    "t": "\t",
    "v": "\v",
    "\\": "\\",
}


def _unescape_pg_copy(val: str) -> str | None:
    if val == r"\N":
        return None
    out: list[str] = []
    i = 0
    n = len(val)
    while i < n:
        ch = val[i]
        if ch == "\\" and i + 1 < n:
            nxt = val[i + 1]
            if nxt in _PG_ESCAPE_MAP:
                out.append(_PG_ESCAPE_MAP[nxt])
                i += 2
            elif nxt == "x" and i + 3 < n:
                out.append(chr(int(val[i + 2 : i + 4], 16)))
                i += 4
            elif nxt in "01234567" and i + 3 < n and all(c in "01234567" for c in val[i + 1 : i + 4]):
                out.append(chr(int(val[i + 1 : i + 4], 8)))
                i += 4
            else:
                out.append(nxt)
                i += 2
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def _parse_pg_array(val: str | None) -> list[str]:
    if not val or val == "{}":
        return []
    inner = val[1:-1]
    if not inner:
        return []
    items: list[str] = []
    cur: list[str] = []
    in_quote = False
    esc = False
    for ch in inner:
        if esc:
            cur.append(ch)
            esc = False
        elif ch == "\\" and in_quote:
            esc = True
        elif ch == '"':
            in_quote = not in_quote
        elif ch == "," and not in_quote:
            items.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
    items.append("".join(cur))
    return items


def parse_copy_tables(sql_path: pathlib.Path, needed_tables: set[str]) -> dict[str, list[dict[str, Any]]]:
    tables: dict[str, list[dict[str, Any]]] = {}
    current_table: str | None = None
    cols: list[str] = []
    header_re = re.compile(r'^COPY public\."([^"]+)" \((.+)\) FROM stdin;$')
    with sql_path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.rstrip("\r\n")
            if current_table is None:
                m = header_re.match(line)
                if m and m.group(1) in needed_tables:
                    current_table = m.group(1)
                    cols = [c.strip().strip('"') for c in m.group(2).split(",")]
                    tables[current_table] = []
            else:
                if line == r"\.":
                    current_table = None
                    cols = []
                else:
                    raw_fields = line.split("\t")
                    if len(raw_fields) == len(cols):
                        tables[current_table].append({c: _unescape_pg_copy(v) for c, v in zip(cols, raw_fields)})
    return tables


def extract_story_from_sql(
    story_id: str,
    drama_id: str | None = None,
    sql_path: pathlib.Path | None = None,
) -> StoryInput:
    """Extract a Story (plus optional sibling Drama) from a PostgreSQL COPY dump into StoryInput."""
    path = sql_path or DEFAULT_SQL_PATH
    if path is None or not path.exists():
        raise FileNotFoundError(
            "PostgreSQL dump path is not configured or does not exist. "
            "Set THEATER_SQL_PATH or pass sql_path explicitly."
        )
    tables = parse_copy_tables(path, {"Story", "User", "Character"})
    stories = {r["id"]: r for r in tables.get("Story", [])}
    users = {r["id"]: r for r in tables.get("User", [])}
    chars = {r["id"]: r for r in tables.get("Character", [])}

    if story_id not in stories:
        raise KeyError(f"Story '{story_id}' not found in {path}")
    srow = stories[story_id]
    drow = stories.get(drama_id) if drama_id else None
    urow = users.get(srow["userId"], {"username": "Student Author"})

    # Collect merged character list from both Story and Drama
    merged_chars: dict[str, dict[str, Any]] = {}
    ordered_ids: list[str] = []

    def add_chars(row: dict[str, Any] | None) -> None:
        if not row:
            return
        cids = _parse_pg_array(row.get("characterIds"))
        snaps_raw = json.loads(row["characterSnapshots"]) if row.get("characterSnapshots") else []
        snap_map = (
            {s["id"]: s for s in snaps_raw if isinstance(s, dict) and "id" in s}
            if isinstance(snaps_raw, list)
            else (snaps_raw or {})
        )
        for cid in list(cids) + [k for k in snap_map if k not in cids]:
            if cid not in ordered_ids:
                ordered_ids.append(cid)
            base = dict(chars.get(cid, {}))
            snap = snap_map.get(cid, {})
            for k, v in snap.items():
                if k not in base or base[k] in (None, ""):
                    base[k] = v
            if cid in merged_chars:
                for k, v in base.items():
                    if k not in merged_chars[cid] or merged_chars[cid][k] in (None, ""):
                        merged_chars[cid][k] = v
            else:
                merged_chars[cid] = base

    add_chars(srow)
    add_chars(drow)

    char_models = [
        CharacterInput(
            id=cid,
            name=(merged_chars[cid].get("name") or "Character").strip(),
            species=merged_chars[cid].get("species") or "",
            age=str(merged_chars[cid].get("age") or ""),
            appearance=merged_chars[cid].get("appearance") or "",
            traits=merged_chars[cid].get("traits") or "",
            background=merged_chars[cid].get("background") or "",
            imageUrl=merged_chars[cid].get("imageUrl") or "",
            spriteUrl=merged_chars[cid].get("spriteUrl") or "",
        )
        for cid in ordered_ids
    ]

    canvas = json.loads(srow["canvas"]) if srow.get("canvas") else {"nodes": [], "edges": []}
    sections = json.loads(srow["sections"]) if srow.get("sections") else []
    nodes = [
        MindmapNode(
            id=str(n.get("id", f"n{idx}")),
            type=str(n.get("type", "idea")),
            label=str(n.get("label") or n.get("text") or ""),
            imageUrl=str(n.get("imageUrl") or ""),
        )
        for idx, n in enumerate(canvas.get("nodes", []))
        if isinstance(n, dict)
    ]

    drama_model: DramaInput | None = None
    if drow:
        dcanvas = json.loads(drow["canvas"]) if drow.get("canvas") else {}
        raw_drama = dcanvas.get("drama", {})
        drama_scenes = [
            DramaSceneInput(
                id=str(sc.get("id") or f"ds{idx + 1}"),
                name=str(sc.get("name") or f"Scene {idx + 1}"),
                backgroundPrompt=str(sc.get("backgroundPrompt") or ""),
                sceneDescription=str(sc.get("sceneDescription") or ""),
                backgroundImageUrl=str(sc.get("backgroundImageUrl") or ""),
                actors=sc.get("actors") or [],
                lines=sc.get("lines") or [],
            )
            for idx, sc in enumerate(raw_drama.get("scenes", []))
            if isinstance(sc, dict)
        ]
        drama_model = DramaInput(
            id=drow["id"],
            title=(drow.get("title") or "").strip(),
            scenes=drama_scenes,
        )

    return StoryInput(
        storyId=story_id,
        title=(srow.get("title") or "Untitled Story").strip(),
        username=(urow.get("username") or "Student Author").strip(),
        sections=[str(s or "") for s in sections],
        mindmap=MindmapInput(nodes=nodes, edges=canvas.get("edges", [])),
        characters=char_models,
        drama=drama_model,
    )
