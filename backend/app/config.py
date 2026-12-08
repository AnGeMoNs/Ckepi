"""Application configuration and physical variable definitions."""

from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# Datasets shipped with the code (read-only on serverless hosts).
BUNDLED_DATA_DIR = Path(__file__).resolve().parent / "data"


INDEPENDENT_VARIABLES: tuple[str, ...] = (
    "topographic_roughness",
    "slope_deg",
    "thermal_inertia",
    "surface_albedo",
    "solar_flux_wm2",
    "subsurface_ice_frac",
    "aridity_index",
    "relative_humidity_pct",
    "uv_irradiance_index",
    "vegetation_lai_proxy",
)

DEPENDENT_VARIABLES: tuple[str, ...] = (
    "diurnal_temp_amplitude_k",
    "nocturnal_cooling_k_hr",
    "mean_surface_temp_k",
    "surface_wind_ms",
    "aeolian_dust_flux",
    "ice_sublimation_rate",
)

BREAKAGE_VARIABLES: tuple[str, ...] = (
    "gravity_g",
    "atm_pressure_mbar",
    "radiation_msv_yr",
)

# Physical scaling sigmas for normalized distance computation across planetary & Earth domains
FEATURE_SCALES: dict[str, float] = {
    "topographic_roughness": 0.25,
    "slope_deg": 10.0,
    "thermal_inertia": 220.0,
    "surface_albedo": 0.15,
    "solar_flux_wm2": 350.0,
    "subsurface_ice_frac": 0.30,
    "aridity_index": 0.25,
    "relative_humidity_pct": 28.0,
    "uv_irradiance_index": 4.5,
    "vegetation_lai_proxy": 0.85,
    "diurnal_temp_amplitude_k": 45.0,
    "nocturnal_cooling_k_hr": 5.5,
    "mean_surface_temp_k": 38.0,
    "surface_wind_ms": 5.0,
    "aeolian_dust_flux": 0.25,
    "ice_sublimation_rate": 0.25,
}


class Settings(BaseSettings):
    """Runtime settings for Ckepi API and data store."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Ckepi API"
    app_version: str = "0.1.0"
    # Runtime data directory. When it differs from BUNDLED_DATA_DIR (a Railway volume, /tmp on
    # Vercel Functions) the bundled datasets are copied into it at startup.
    data_dir: Path = BUNDLED_DATA_DIR
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
    ]
    breakage_alert_threshold: float = 0.60
    default_h3_resolution: int = 3
    # No configured token means administrative refresh is disabled (HTTP 401).
    admin_token: str | None = None
    probe_rate_limit_per_min: int = 30
    # Global ceiling for live probes: a spoofed or shared client address cannot push the external
    # open-data APIs (Open-Meteo, NASA, Macrostrat) into HTTP 429 for everybody.
    probe_global_rate_limit_per_min: int = Field(default=300, ge=1)
    max_probed_sites: int = 50
    openrouter_api_key: str | None = None
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_model: str = "openrouter/free"
    openrouter_fallback_models: list[str] = []
    openrouter_timeout_seconds: float = 35.0
    openrouter_site_url: str = "https://github.com/ckepi"
    openrouter_app_name: str = "Ckepi Planetary Analogs"
    ai_rate_limit_per_min: int = 12
    # Global ceiling for uncached LLM calls, whatever client address they claim.
    ai_global_rate_limit_per_min: int = Field(default=30, ge=1)
    ai_cache_ttl_hours: int = 168
    # Largest request body accepted (JSON bodies here are a few kB; HTTP 413 above this).
    max_request_body_bytes: int = Field(default=256 * 1024, ge=1024)
    # Free-tier hosting knobs (Railway Free 0.5 GB RAM, Vercel Hobby Functions).
    # Precompute real-DEM terrain comparisons in a background thread at startup. Useful on an
    # always-on server; on hosts that sleep or cold-start it only burns CPU on every wake-up.
    warm_terrain_cache: bool = True
    # Server-side cap on cells returned by one search/probe (a 12 000-cell search peaks ~450 MB).
    max_search_limit: int = Field(default=12000, ge=1, le=12000)
    # Budget for CPU-heavy endpoints (decompose, search, compare, tile proxy): per client and global.
    heavy_rate_limit_per_min: int = Field(default=60, ge=1)
    heavy_global_rate_limit_per_min: int = Field(default=600, ge=1)


settings = Settings()
