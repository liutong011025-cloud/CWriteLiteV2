"""Character portrait matting & SHA-256 cached cutouts + media download helper.

Uses border-connected BFS flood-fill, guarded interior-loop background removal,
edge cream decontamination, detached speck cleanup, and tight foot cropping.
"""
from __future__ import annotations

import hashlib
import pathlib
import urllib.request
from collections import deque

import numpy as np
from PIL import Image

from .config import CACHE_DIR, SERVICE_ROOT, ensure_runtime_dirs


def download_cached_image(url: str, allow_missing: bool = False) -> pathlib.Path | None:
    """Download a remote image once and cache it by URL SHA-256."""
    ensure_runtime_dirs()
    if not url:
        return None
    # Support already-local file paths inside SERVICE_ROOT
    p_local = pathlib.Path(url)
    if p_local.exists():
        return p_local
    p_rel = SERVICE_ROOT / url.lstrip("/")
    if p_rel.exists():
        return p_rel

    key = hashlib.sha256(url.encode("utf-8")).hexdigest()[:24]
    ext = pathlib.Path(url.split("?")[0]).suffix.lower()
    if ext not in (".png", ".webp", ".jpg", ".jpeg"):
        ext = ".webp"
    dest = CACHE_DIR / "downloads" / f"{key}{ext}"
    if dest.exists() and dest.stat().st_size > 0:
        return dest

    try:
        req = urllib.request.Request(url, headers={"User-Agent": "CWriteTheaterWorker/1.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            if resp.status != 200:
                raise RuntimeError(f"HTTP {resp.status} downloading {url}")
            data = resp.read()
        tmp = dest.with_suffix(".tmp")
        tmp.write_bytes(data)
        with Image.open(tmp) as im:
            im.verify()
        tmp.replace(dest)
        return dest
    except Exception:
        if allow_missing:
            return None
        raise


def _sample_border_bg(rgb: np.ndarray) -> np.ndarray:
    border = np.concatenate(
        [
            rgb[:4, :, :].reshape(-1, 3),
            rgb[-4:, :, :].reshape(-1, 3),
            rgb[:, :4, :].reshape(-1, 3),
            rgb[:, -4:, :].reshape(-1, 3),
        ],
        axis=0,
    )
    return np.median(border, axis=0).astype(np.float32)


def _perceptual_dist(rgb: np.ndarray, bg: np.ndarray) -> np.ndarray:
    diff = rgb.astype(np.float32) - bg[None, None, :]
    weights = np.array([0.299, 0.587, 0.114], dtype=np.float32) * 3.0
    return np.sqrt(np.sum((diff ** 2) * weights[None, None, :], axis=2))


def _flood_fill_border(dist: np.ndarray, thresh: float = 28.0) -> np.ndarray:
    h, w = dist.shape
    bg_mask = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        if dist[0, x] <= thresh:
            bg_mask[0, x] = True
            q.append((0, x))
        if dist[h - 1, x] <= thresh and not bg_mask[h - 1, x]:
            bg_mask[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(1, h - 1):
        if dist[y, 0] <= thresh and not bg_mask[y, 0]:
            bg_mask[y, 0] = True
            q.append((y, 0))
        if dist[y, w - 1] <= thresh and not bg_mask[y, w - 1]:
            bg_mask[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        y, x = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not bg_mask[ny, nx]:
                if dist[ny, nx] <= thresh:
                    bg_mask[ny, nx] = True
                    q.append((ny, nx))
    return bg_mask


def _remove_interior_bg_loops(
    rgb: np.ndarray, dist: np.ndarray, bg_mask: np.ndarray, bg_rgb: np.ndarray
) -> np.ndarray:
    h, w = dist.shape
    max_c = rgb.max(axis=2).astype(np.float32)
    min_c = rgb.min(axis=2).astype(np.float32)
    sat = (max_c - min_c) / np.maximum(max_c, 1.0)
    bg_sat = float((bg_rgb.max() - bg_rgb.min()) / max(bg_rgb.max(), 1.0))

    cand = (~bg_mask) & (dist < 14.0) & (np.abs(sat - bg_sat) < 0.08)
    visited = np.zeros((h, w), dtype=bool)
    ys, xs = np.nonzero(cand)

    for y0, x0 in zip(ys, xs):
        if visited[y0, x0]:
            continue
        comp: list[tuple[int, int]] = []
        q = deque([(int(y0), int(x0))])
        visited[y0, x0] = True
        while q:
            y, x = q.popleft()
            comp.append((y, x))
            for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and cand[ny, nx]:
                    visited[ny, nx] = True
                    q.append((ny, nx))
        if len(comp) >= 180:
            comp_set = set(comp)
            outline_hits = 0
            border_hits = 0
            for y, x in comp:
                for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and (ny, nx) not in comp_set:
                        border_hits += 1
                        lum = 0.299 * rgb[ny, nx, 0] + 0.587 * rgb[ny, nx, 1] + 0.114 * rgb[ny, nx, 2]
                        if lum < 145:
                            outline_hits += 1
            if border_hits > 0 and (outline_hits / border_hits) >= 0.45:
                for y, x in comp:
                    bg_mask[y, x] = True
    return bg_mask


def _keep_main_subject_and_clean_feet(rgba: np.ndarray, bg_rgb: np.ndarray) -> np.ndarray:
    h, w, _ = rgba.shape
    fg = rgba[:, :, 3] > 20
    visited = np.zeros((h, w), dtype=bool)
    comps: list[list[tuple[int, int]]] = []
    ys, xs = np.nonzero(fg)

    for y0, x0 in zip(ys, xs):
        if visited[y0, x0]:
            continue
        comp: list[tuple[int, int]] = []
        q = deque([(int(y0), int(x0))])
        visited[y0, x0] = True
        while q:
            y, x = q.popleft()
            comp.append((y, x))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dy == 0 and dx == 0:
                        continue
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and fg[ny, nx]:
                        visited[ny, nx] = True
                        q.append((ny, nx))
        comps.append(comp)

    if comps:
        max_len = max(len(c) for c in comps)
        for comp in comps:
            if len(comp) < max(250, max_len * 0.02):
                for y, x in comp:
                    rgba[y, x, 3] = 0

    ys2, _ = np.nonzero(rgba[:, :, 3] > 20)
    if len(ys2) > 0:
        y_bot = int(ys2.max())
        y_top = int(ys2.min())
        foot_band = int(y_bot - 0.09 * (y_bot - y_top))
        rgb = rgba[:, :, :3].astype(np.float32)
        dist = _perceptual_dist(rgb, bg_rgb)
        a = rgba[:, :, 3]
        smudge = (np.arange(h)[:, None] >= foot_band) & (a > 0) & (a < 235) & (dist < 75.0)
        rgba[smudge, 3] = 0
    return rgba


def matte_character_file(src_path: pathlib.Path, sprite_ref_path: pathlib.Path | None = None) -> pathlib.Path:
    """Matte a character image to transparent RGBA PNG, cached by source bytes SHA-256."""
    ensure_runtime_dirs()
    raw_bytes = src_path.read_bytes()
    h_obj = hashlib.sha256(raw_bytes)
    if sprite_ref_path and sprite_ref_path.exists():
        h_obj.update(sprite_ref_path.read_bytes())
    digest = h_obj.hexdigest()[:24]
    cached_png = CACHE_DIR / "cutouts" / f"{digest}.png"
    if cached_png.exists() and cached_png.stat().st_size > 0:
        return cached_png

    im = Image.open(src_path).convert("RGBA")
    arr = np.array(im, dtype=np.uint8)
    rgb = arr[:, :, :3].astype(np.float32)
    existing_alpha = arr[:, :, 3].astype(np.float32)

    # If the source image is already genuinely transparent around border, keep its alpha + clean crop
    border_alpha = np.concatenate(
        [existing_alpha[:4, :].ravel(), existing_alpha[-4:, :].ravel(), existing_alpha[:, :4].ravel(), existing_alpha[:, -4:].ravel()]
    )
    if float(np.median(border_alpha)) < 32.0:
        out_rgba = arr.copy()
    else:
        bg_rgb = _sample_border_bg(rgb)
        dist = _perceptual_dist(rgb, bg_rgb)
        bg_mask = _flood_fill_border(dist, thresh=28.0)
        bg_mask = _remove_interior_bg_loops(rgb, dist, bg_mask, bg_rgb)
        alpha = np.where(bg_mask, 0.0, 255.0).astype(np.float32)

        if sprite_ref_path and sprite_ref_path.exists():
            sp_arr = np.array(Image.open(sprite_ref_path).convert("RGBA"), dtype=np.float32)
            if sp_arr.shape[:2] == alpha.shape:
                alpha = np.minimum(alpha, sp_arr[:, :, 3])

        trans = alpha < 128
        pad = np.pad(trans, 1, mode="constant", constant_values=True)
        adj_bg = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
        adj_bg2 = pad[:-2, :-2] | pad[:-2, 2:] | pad[2:, :-2] | pad[2:, 2:] | adj_bg

        rim = (~trans) & adj_bg2
        rim_blend = rim & (dist < 62.0)
        t = np.clip((dist - 22.0) / (62.0 - 22.0), 0.0, 1.0)
        alpha[rim_blend] = np.minimum(alpha[rim_blend], t[rim_blend] * 255.0)

        out_rgb = rgb.copy()
        decontam_mask = (alpha > 0) & (alpha < 250)
        if np.any(decontam_mask):
            a_norm = np.maximum(alpha[decontam_mask] / 255.0, 0.14)[:, None]
            fg_est = (rgb[decontam_mask] - (1.0 - a_norm) * bg_rgb[None, :]) / a_norm
            out_rgb[decontam_mask] = np.clip(fg_est, 0.0, 255.0)

        out_alpha = np.clip(np.round(alpha), 0, 255).astype(np.uint8)
        out_rgba = np.dstack([np.clip(np.round(out_rgb), 0, 255).astype(np.uint8), out_alpha])
        out_rgba = _keep_main_subject_and_clean_feet(out_rgba, bg_rgb)

    h, w, _ = out_rgba.shape
    ys, xs = np.nonzero(out_rgba[:, :, 3] > 8)
    if len(ys) > 0:
        y0 = max(0, int(ys.min()) - 8)
        y1 = min(h, int(ys.max()) + 9)
        x0 = max(0, int(xs.min()) - 8)
        x1 = min(w, int(xs.max()) + 9)
        out_rgba = out_rgba[y0:y1, x0:x1]

    tmp = cached_png.with_suffix(".tmp.png")
    Image.fromarray(out_rgba, mode="RGBA").save(tmp)
    tmp.replace(cached_png)
    return cached_png
