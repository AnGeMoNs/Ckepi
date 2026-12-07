"""Export a static snapshot of the Ckepi API so the deployed frontend works without a backend.

The science mode calls the API for the catalogue, the analog search, the causal decomposition and
cell comparisons. When the API is unreachable (e.g. the backend host is paused), the frontend reads
these files instead (frontend/src/api/client.ts). Every file is a real engine response produced
through the same API code paths; nothing is hand-written.

Covered: every planetary site × preset test profiles (with and without classic benchmarks), both
decomposition models, the comparison of the top-ranked cells of every search, and the Antofagasta
cells the home and Explore views open directly. Not covered (needs the live backend): free probing
of new coordinates, H3 refinement, AI analysis, dataset refresh, custom weights, other models for
the search.

The export is resumable: existing files are kept, so an interrupted run can simply be restarted.
Phases, cheapest first (a cell comparison costs a few seconds, everything else is fast):
  core              catalogue, decompositions, searches, textures, AI status
  compare-default   comparisons for the default profile (causal_auto) + the Antofagasta cells
  compare-profiles  comparisons for the other preset profiles
  all               the three phases in order (default)

Usage (from backend/):  .venv/bin/python scripts/export_demo_snapshot.py [--phase P] [--fresh]
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
from datetime import datetime, timezone
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend" / "public" / "data" / "snapshot"
DATA = ROOT / "backend" / "app" / "data"

DEFAULT_PROFILE = "causal_auto"
PROFILES = (
    DEFAULT_PROFILE,
    "navigation_landing",
    "rover_mobility",
    "isru_ice_drilling",
    "lava_tube_habitat",
    "solar_power_thermal",
)
MODELS = ("ridge", "random_forest")
SEARCH_MODEL = "ridge"
TOP_CELLS_PER_SEARCH = 12
# Antofagasta cells opened directly by the home, Explore and STEAM views (candidate, neighbours,
# negative control); see frontend/src/components/worlds/*.tsx and expedition/types.ts.
FIXED_CELLS = ("83b224fffffffff", "83b220fffffffff", "83b225fffffffff", "83b221fffffffff")
TEXTURES = {
    "moon": ("moon_wac", "moon_lola"),
    "mars": ("mars_color", "mars_mola"),
}
PHASES = ("core", "compare-default", "compare-profiles")


def write(path: Path, payload: object) -> None:
    """Write JSON atomically so an interrupted run never leaves a truncated file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n"
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def search_path(site: str, profile: str, exclude: bool) -> Path:
    return OUT / "search" / f"{site}--{profile}--{'discovery' if exclude else 'all'}.json"


def top_cells(site: str, profile: str) -> list[str]:
    """Top-ranked cells of both search variants, read back from the exported files."""
    cells: list[str] = []
    for exclude in (False, True):
        path = search_path(site, profile, exclude)
        if not path.exists():
            continue
        matches = json.loads(path.read_text(encoding="utf-8"))["matches"]
        for match in matches[:TOP_CELLS_PER_SEARCH]:
            if match["earth_cell_h3"] not in cells:
                cells.append(match["earth_cell_h3"])
    return cells


def export_core(client: TestClient, site_ids: list[str]) -> None:
    for site in site_ids:
        for model in MODELS:
            path = OUT / "decompose" / f"{site}--{model}.json"
            if path.exists():
                continue
            res = client.post("/api/v1/decompose", json={"site_id": site, "model_type": model})
            res.raise_for_status()
            write(path, res.json())
        for profile in PROFILES:
            for exclude in (False, True):
                path = search_path(site, profile, exclude)
                if path.exists():
                    continue
                body = {
                    "site_id": site,
                    "model_type": SEARCH_MODEL,
                    "distance_metric": "euclidean",
                    "test_profile": profile,
                    "min_s_ind": 0,
                    "min_s_dep": 0,
                    "exclude_benchmarks": exclude,
                    "penalize_estimated": False,
                    "limit": 250,
                    "compact_tail": True,
                }
                res = client.post("/api/v1/analogs/search", json=body)
                res.raise_for_status()
                write(path, res.json())
        print(f"core: {site} done", flush=True)

    ai = client.get("/api/v1/ai/status")
    write(OUT / "ai-status.json", ai.json() if ai.status_code == 200 else {"enabled": False})

    for body, layers in TEXTURES.items():
        for layer in layers:
            src = DATA / f"planet_texture_{body}_{layer}.jpg"
            dst = OUT / "textures" / body / f"{layer}.jpg"
            if src.exists() and not dst.exists():
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(src, dst)


def export_compares(client: TestClient, site: str, profile: str, cells: list[str]) -> None:
    params = {"model_type": SEARCH_MODEL}
    if profile != DEFAULT_PROFILE:
        params["test_profile"] = profile
    for h3 in cells:
        path = OUT / "compare" / site / profile / f"{h3}.json"
        if path.exists():
            continue
        res = client.get(f"/api/v1/analogs/{h3}/compare/{site}", params=params)
        if res.status_code == 200:
            write(path, res.json())
    print(f"compare: {site} / {profile} done", flush=True)


def write_meta(site_ids: list[str]) -> None:
    def count(sub: str) -> int:
        folder = OUT / sub
        return sum(1 for _ in folder.rglob("*.json")) if folder.exists() else 0

    write(
        OUT / "meta.json",
        {
            "generated_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "sites": site_ids,
            "profiles": list(PROFILES),
            "decomposition_models": list(MODELS),
            "search_model": SEARCH_MODEL,
            "top_cells_per_search": TOP_CELLS_PER_SEARCH,
            "fixed_cells": list(FIXED_CELLS),
            "counts": {sub: count(sub) for sub in ("decompose", "search", "compare")},
            "note": "Static snapshot of real Ckepi engine responses, used when the API is unreachable.",
        },
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--phase", choices=(*PHASES, "all"), default="all")
    parser.add_argument("--fresh", action="store_true", help="delete the existing snapshot first")
    args = parser.parse_args()
    phases = PHASES if args.phase == "all" else (args.phase,)

    if args.fresh and OUT.exists():
        shutil.rmtree(OUT)
    with TestClient(app) as client:
        sites = client.get("/api/v1/planetary-sites")
        sites.raise_for_status()
        write(OUT / "sites.json", sites.json())
        site_ids = [s["site_id"] for s in sites.json()]

        if "core" in phases:
            export_core(client, site_ids)
        if "compare-default" in phases:
            for site in site_ids:
                cells = top_cells(site, DEFAULT_PROFILE)
                cells += [c for c in FIXED_CELLS if c not in cells]
                export_compares(client, site, DEFAULT_PROFILE, cells)
        if "compare-profiles" in phases:
            for site in site_ids:
                for profile in PROFILES[1:]:
                    export_compares(client, site, profile, top_cells(site, profile))

    write_meta(site_ids)
    print(json.dumps(json.loads((OUT / "meta.json").read_text(encoding="utf-8"))["counts"]), flush=True)


if __name__ == "__main__":
    main()
