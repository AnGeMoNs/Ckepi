import type { ParamIconName } from "./ParamIcon";

/** Cardboard illustration for each engine variable (one family for Explorar, Aprender and the student panel). */
export const VARIABLE_ART: Record<string, ParamIconName> = {
  topographic_roughness: "relief",
  slope_deg: "slope",
  thermal_inertia: "soil",
  surface_albedo: "solar",
  solar_flux_wm2: "solar",
  subsurface_ice_frac: "water",
  aridity_index: "vegetation",
  relative_humidity_pct: "water",
  uv_irradiance_index: "radiation",
  vegetation_lai_proxy: "vegetation",
  diurnal_temp_amplitude_k: "temperature",
  nocturnal_cooling_k_hr: "temperature",
  mean_surface_temp_k: "temperature",
  surface_wind_ms: "wind",
  aeolian_dust_flux: "wind",
  ice_sublimation_rate: "water",
};

export function variableArt(varKey: string): ParamIconName {
  return VARIABLE_ART[varKey] ?? "relief";
}
