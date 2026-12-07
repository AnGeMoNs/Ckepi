"""Free-tier hosting safeguards: data seeding, CPU budgets, server-side caps and input bounds."""

from types import SimpleNamespace

from fastapi import HTTPException
from fastapi.testclient import TestClient
import pandas as pd
from pydantic import ValidationError
import pytest
from starlette.requests import Request

from app import main, serve
from app.config import Settings, settings
from app.etl import seed_datasets

JEZERO = "mars_jezero_crater"
ATACAMA_CELL = "83b224fffffffff"


def test_seed_copies_bundle_once_without_overwriting(tmp_path, monkeypatch):
    bundle = tmp_path / "bundle"
    (bundle / "derived").mkdir(parents=True)
    (bundle / "ckepi.duckdb").write_bytes(b"bundled-db")
    (bundle / "derived" / "terrain.json").write_text("{}", encoding="utf-8")
    monkeypatch.setattr(seed_datasets, "BUNDLED_DATA_DIR", bundle)
    runtime = tmp_path / "volume"
    runtime.mkdir()
    # A probe already wrote to the runtime store (persistent volume): never clobber it.
    (runtime / "ckepi.duckdb").write_bytes(b"runtime-db")

    assert seed_datasets.seed_data_dir_from_bundle(runtime) == runtime
    assert (runtime / "ckepi.duckdb").read_bytes() == b"runtime-db"
    assert (runtime / "derived" / "terrain.json").read_text(encoding="utf-8") == "{}"
    assert (runtime / ".ckepi-seeded").exists()
    assert not list(runtime.rglob("*.seeding"))

    (bundle / "later.json").write_text("[]", encoding="utf-8")
    seed_datasets.seed_data_dir_from_bundle(runtime)
    assert not (runtime / "later.json").exists()


def test_seed_creates_missing_tmp_dir(tmp_path, monkeypatch):
    bundle = tmp_path / "bundle"
    bundle.mkdir()
    (bundle / "planetary_sites.json").write_text("[]", encoding="utf-8")
    monkeypatch.setattr(seed_datasets, "BUNDLED_DATA_DIR", bundle)
    runtime = tmp_path / "tmp" / "ckepi-data"  # e.g. DATA_DIR=/tmp/ckepi-data on a cold start

    seed_datasets.seed_data_dir_from_bundle(runtime)
    assert (runtime / "planetary_sites.json").read_text(encoding="utf-8") == "[]"


def test_seed_is_noop_when_runtime_dir_is_the_bundle(tmp_path, monkeypatch):
    bundle = tmp_path / "bundle"
    bundle.mkdir()
    monkeypatch.setattr(seed_datasets, "BUNDLED_DATA_DIR", bundle)
    seed_datasets.seed_data_dir_from_bundle(bundle)
    assert list(bundle.iterdir()) == []


def test_heavy_rate_limit_has_client_and_global_budgets(monkeypatch):
    monkeypatch.setattr(settings, "heavy_rate_limit_per_min", 2)
    monkeypatch.setattr(settings, "heavy_global_rate_limit_per_min", 3)

    def attempt(host: str) -> int:
        try:
            main._enforce_heavy_rate_limit(Request({"type": "http", "client": (host, 123)}))
            return 200
        except HTTPException as exc:
            assert exc.headers == {"Retry-After": "60"}
            assert exc.detail["error_key"] == "errors.rate_limited"
            return exc.status_code

    assert [attempt("a"), attempt("a"), attempt("a")] == [200, 200, 429]
    # Client b still has its own budget, but only one global slot is left.
    assert [attempt("b"), attempt("b")] == [200, 429]


@pytest.mark.parametrize("method,path,body", [
    ("post", "/api/v1/decompose", {"site_id": JEZERO}),
    ("post", "/api/v1/analogs/search", {"site_id": JEZERO}),
    ("get", f"/api/v1/analogs/{ATACAMA_CELL}/compare/{JEZERO}", None),
    ("get", "/api/v1/tiles/trek/mars/0/0/0.jpg", None),
])
def test_heavy_endpoints_obey_budget(monkeypatch, method, path, body):
    monkeypatch.setattr(settings, "heavy_rate_limit_per_min", 0)
    client = TestClient(main.app)
    result = client.post(path, json=body) if method == "post" else client.get(path)
    assert result.status_code == 429
    assert result.json()["detail"]["error_key"] == "errors.rate_limited"


def test_search_limit_is_capped_server_side(monkeypatch):
    captured: dict[str, object] = {}

    class _Captured(Exception):
        pass

    def fake_match(**kwargs):
        captured.update(kwargs)
        raise _Captured

    monkeypatch.setattr(settings, "max_search_limit", 25)
    monkeypatch.setattr(
        main, "_get_decomposition_cached",
        lambda *_args, **_kw: SimpleNamespace(global_iv_weights={}),
    )
    monkeypatch.setattr(main, "load_earth_grid", lambda *_args, **_kw: pd.DataFrame())
    monkeypatch.setattr(main, "match_terrestrial_analogs", fake_match)
    with pytest.raises(_Captured):
        TestClient(main.app).post("/api/v1/analogs/search", json={
            "site_id": JEZERO, "limit": 12000, "detail_limit": 12000,
        })
    assert captured["limit"] == 25
    assert captured["detail_limit"] == 25


@pytest.mark.parametrize("path", [
    f"/api/v1/analogs/not-a-cell/compare/{JEZERO}",
    f"/api/v1/analogs/{ATACAMA_CELL}/compare/bad$site",
    f"/api/v1/analogs/{ATACAMA_CELL}/compare/{'x' * 81}",
    f"/api/v1/analogs/{ATACAMA_CELL}/compare/{JEZERO}?iv_weights={'a' * 2001}",
    "/api/v1/earth/not-a-cell/datasets",
])
def test_malformed_path_and_query_params_are_rejected(path):
    assert TestClient(main.app).get(path).status_code == 422


@pytest.mark.parametrize("site_id", ["", "x" * 81, "../../etc/passwd", "mars jezero", "<script>"])
@pytest.mark.parametrize("endpoint", ["/api/v1/decompose", "/api/v1/analogs/search"])
def test_malformed_site_ids_are_rejected(endpoint, site_id):
    assert TestClient(main.app).post(endpoint, json={"site_id": site_id}).status_code == 422


@pytest.mark.parametrize("field,value", [
    ("max_search_limit", 0),
    ("max_search_limit", 12001),
    ("heavy_rate_limit_per_min", 0),
    ("heavy_global_rate_limit_per_min", 0),
])
def test_free_tier_settings_reject_out_of_range_values(field, value):
    with pytest.raises(ValidationError):
        Settings(**{field: value})


def test_free_tier_settings_read_environment(monkeypatch):
    monkeypatch.setenv("WARM_TERRAIN_CACHE", "false")
    monkeypatch.setenv("MAX_SEARCH_LIMIT", "5000")
    configured = Settings()
    assert configured.warm_terrain_cache is False
    assert configured.max_search_limit == 5000


def test_lifespan_skips_terrain_warmup_when_disabled(monkeypatch):
    monkeypatch.setattr(settings, "warm_terrain_cache", False)
    started: list[object] = []
    monkeypatch.setattr(main, "warm_real_comparisons", lambda *args: started.append(args))
    with TestClient(main.app) as client:
        assert client.get("/api/v1/health").status_code == 200
    assert started == []


def test_serve_entrypoint_listens_on_port_behind_proxy(monkeypatch):
    calls: dict[str, object] = {}
    monkeypatch.setattr(serve.uvicorn, "run", lambda app, **kw: calls.update(app=app, **kw))
    monkeypatch.setenv("PORT", "9123")
    serve.main()
    assert calls["app"] == "app.main:app"
    assert calls["port"] == 9123
    assert calls["workers"] == 1
    assert calls["proxy_headers"] is True
