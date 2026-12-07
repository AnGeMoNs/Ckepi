import type {
  AnalogRefineResponse,
  AnalogSearchResponse,
  ApiErrorDetail,
  DecompositionModelType,
  DecompositionResponse,
  DistanceMetricType,
  MissionAiAnalysisRequest,
  MissionAiAnalysisResponse,
  MissionAiStatusResponse,
  MultiAgencyCatalogResponse,
  PlanetaryBody,
  PlanetaryProbeResponse,
  PlanetarySite,
  SiteComparisonResponse,
  TestProfileType,
} from "../types/analog";

export class ApiClientError extends Error {
  public readonly errorKey: string;
  public readonly params: Record<string, string>;
  /** True when no Ckepi API answered: network failure, timeout, host/proxy error or non-API body. */
  public readonly outage: boolean;

  constructor(errorKey: string, params: Record<string, string> = {}, outage = false) {
    super(errorKey);
    this.name = "ApiClientError";
    this.errorKey = errorKey;
    this.params = params;
    this.outage = outage;
  }
}

interface FastApiErrorPayload {
  detail?: ApiErrorDetail | string;
}

const MAX_CACHE_ENTRIES = 64;
const responseCache = new Map<string, unknown>();

function getCached<T>(key: string): T | undefined {
  if (!responseCache.has(key)) return undefined;
  const val = responseCache.get(key) as T;
  responseCache.delete(key);
  responseCache.set(key, val);
  return val;
}

function setCached<T>(key: string, val: T): T {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(key, val);
  return val;
}

export function clearApiCache(): void {
  responseCache.clear();
}

// --- Backend failover ----------------------------------------------------------------------
// The site proxies /api/* to the primary backend (Railway) and /api-alt/* to a standby running
// the same FastAPI app (Vercel Functions). A request moves on to the next backend only when no
// API answered (ApiClientError.outage); validation errors, 404 site_not_found or 429 come from a
// live backend and are reported as they are.

const API_PREFIX = "/api/";
const API_BASES: readonly string[] = ["/api/", "/api-alt/"];
/** A sleeping free-tier backend needs ~15 s to wake up plus up to ~10 s for a terrain comparison. */
const API_ATTEMPT_TIMEOUT_MS = 45_000;
/** Once a backend failed, keep using the one that answered for this long. */
const PREFERRED_BASE_TTL_MS = 5 * 60_000;

let preferredBase = 0;
let preferredBaseSince = 0;

function backendOrder(): number[] {
  if (preferredBase !== 0 && Date.now() - preferredBaseSince > PREFERRED_BASE_TTL_MS) {
    preferredBase = 0;
  }
  return [preferredBase, ...API_BASES.map((_, index) => index).filter((i) => i !== preferredBase)];
}

function onBackend(url: string, base: number): string {
  return url.startsWith(API_PREFIX) ? `${API_BASES[base]}${url.slice(API_PREFIX.length)}` : url;
}

function isFastApiPayload(payload: unknown): payload is FastApiErrorPayload {
  return typeof payload === "object" && payload !== null && "detail" in payload;
}

async function errorFromResponse(response: Response): Promise<ApiClientError> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!isFastApiPayload(payload)) {
    // The host, proxy or static fallback replied instead of the API (sleeping or removed backend).
    return new ApiClientError("errors.analysis_server_error", {}, true);
  }
  const detail = payload.detail;
  if (detail && typeof detail === "object" && !Array.isArray(detail) && detail.error_key) {
    return new ApiClientError(detail.error_key, detail.params ?? {});
  }
  return new ApiClientError(
    response.status >= 500 ? "errors.analysis_server_error" : "errors.unknown_error"
  );
}

async function fetchApiResponse(url: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        "Content-Type": "application/json",
      },
      ...init,
    });
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new ApiClientError("errors.network_error", {}, true);
  }
  if (!response.ok) throw await errorFromResponse(response);
  return response;
}

/** One backend attempt, bounded by API_ATTEMPT_TIMEOUT_MS and the caller's abort signal. */
async function fetchJsonOnce<T>(url: string, init?: RequestInit): Promise<T> {
  const callerSignal = init?.signal ?? null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_ATTEMPT_TIMEOUT_MS);
  const forwardAbort = (): void => controller.abort();
  if (callerSignal?.aborted) controller.abort();
  callerSignal?.addEventListener("abort", forwardAbort, { once: true });
  try {
    const response = await fetchApiResponse(url, { ...init, signal: controller.signal });
    try {
      return (await response.json()) as T;
    } catch (error) {
      if (callerSignal?.aborted) throw error;
      throw new ApiClientError("errors.invalid_response", {}, true);
    }
  } catch (error) {
    // Our own timeout aborts the fetch: report it as an outage, not as the caller's abort.
    if (callerSignal?.aborted || error instanceof ApiClientError) throw error;
    throw new ApiClientError("errors.network_error", {}, true);
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", forwardAbort);
  }
}

async function fetchJsonWithFailover<T>(url: string, init?: RequestInit): Promise<T> {
  let lastError: unknown = new ApiClientError("errors.network_error", {}, true);
  for (const base of backendOrder()) {
    try {
      const data = await fetchJsonOnce<T>(onBackend(url, base), init);
      if (base !== preferredBase) {
        preferredBase = base;
        preferredBaseSince = Date.now();
      }
      return data;
    } catch (error) {
      if (init?.signal?.aborted || !isOutage(error)) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

// --- Static snapshot fallback -------------------------------------------------------------
// When the analysis API is unreachable (backend host paused, rewrite target gone), the science
// mode reads real engine responses exported by backend/scripts/export_demo_snapshot.py into
// /data/snapshot. Only request shapes covered by that export are served; anything else fails
// with errors.snapshot_unavailable instead of silently substituting different parameters.

const SNAPSHOT_ROOT = "/data/snapshot";
const SNAPSHOT_MODEL: DecompositionModelType = "ridge";
const SNAPSHOT_PROFILES: readonly TestProfileType[] = [
  "causal_auto",
  "navigation_landing",
  "rover_mobility",
  "isru_ice_drilling",
  "lava_tube_habitat",
  "solar_power_thermal",
];
/** After every backend failed, go straight to the snapshot for this long before trying again. */
const API_RETRY_AFTER_MS = 60_000;
/** Largest ranked list per exported search file (the frontend's default page size). */
const SNAPSHOT_SEARCH_SIZE = 250;

let apiDownSince: number | null = null;

function apiLooksDown(): boolean {
  if (apiDownSince === null) return false;
  if (Date.now() - apiDownSince > API_RETRY_AFTER_MS) {
    apiDownSince = null;
    return false;
  }
  return true;
}

interface SnapshotSource<T> {
  /** Path under SNAPSHOT_ROOT, or null when the request is outside the exported coverage. */
  path: string | null;
  transform?: (data: T) => T;
  /**
   * The exported file answers this request exactly as the live engine would, so it is served
   * straight from the static CDN without waking a backend. A function decides on the
   * transformed data; otherwise the snapshot is only a fallback when every backend is down.
   */
  exact?: boolean | ((data: T) => boolean);
}

function isOutage(error: unknown): boolean {
  return error instanceof ApiClientError && error.outage;
}

function snapshotName(...parts: string[]): string {
  return parts.map((p) => encodeURIComponent(p)).join("--");
}

async function loadSnapshot<T>(source: SnapshotSource<T>, signal?: AbortSignal | null): Promise<T> {
  if (!source.path) throw new ApiClientError("errors.snapshot_unavailable");
  let data: T;
  try {
    const response = await fetch(`${SNAPSHOT_ROOT}/${source.path}`, { signal: signal ?? undefined });
    if (!response.ok) throw new ApiClientError("errors.snapshot_unavailable");
    data = (await response.json()) as T;
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiClientError("errors.snapshot_unavailable");
  }
  return source.transform ? source.transform(data) : data;
}

/** The snapshot when it is an exact answer, undefined when the live engine must decide. */
async function exactSnapshot<T>(
  source: SnapshotSource<T>,
  signal?: AbortSignal | null
): Promise<T | undefined> {
  if (!source.path || !source.exact) return undefined;
  try {
    const data = await loadSnapshot(source, signal);
    return source.exact === true || source.exact(data) ? data : undefined;
  } catch (error) {
    if (signal?.aborted) throw error;
    return undefined;
  }
}

async function requestJson<T>(
  url: string,
  init?: RequestInit,
  cacheKey?: string,
  snapshot?: SnapshotSource<T>
): Promise<T> {
  if (cacheKey) {
    const hit = getCached<T>(cacheKey);
    if (hit !== undefined) return hit;
  }
  const remember = (data: T): T => (cacheKey ? setCached(cacheKey, data) : data);
  const signal = init?.signal;

  if (snapshot) {
    const exact = await exactSnapshot(snapshot, signal);
    if (exact !== undefined) return remember(exact);
    if (snapshot.path && apiLooksDown()) return remember(await loadSnapshot(snapshot, signal));
  }

  try {
    const data = await fetchJsonWithFailover<T>(url, init);
    apiDownSince = null;
    return remember(data);
  } catch (error) {
    if (!snapshot || signal?.aborted || !isOutage(error)) throw error;
    apiDownSince = Date.now();
    return remember(await loadSnapshot(snapshot, signal));
  }
}

/** Texture URLs for the 3D globe: the static copy first, then whichever backend answers. */
export function planetTextureUrls(body: PlanetaryBody, layer: string): string[] {
  const local = `${SNAPSHOT_ROOT}/textures/${body}/${layer}.jpg`;
  const live = onBackend(`/api/v1/textures/planet/${body}/${layer}.jpg`, backendOrder()[0]);
  return [local, live];
}

export function fetchPlanetarySites(signal?: AbortSignal): Promise<PlanetarySite[]> {
  return requestJson<PlanetarySite[]>("/api/v1/planetary-sites", { signal }, "sites", {
    path: "sites.json",
    exact: true,
  });
}

export function runDecomposition(
  siteId: string,
  modelType: DecompositionModelType,
  signal?: AbortSignal
): Promise<DecompositionResponse> {
  const body = JSON.stringify({
    site_id: siteId,
    model_type: modelType,
  });
  return requestJson<DecompositionResponse>(
    "/api/v1/decompose",
    {
      method: "POST",
      signal,
      body,
    },
    `decomp:${body}`,
    { path: `decompose/${snapshotName(siteId, modelType)}.json`, exact: true }
  );
}

function hasEntries(values?: Record<string, number>): boolean {
  return values !== undefined && Object.keys(values).length > 0;
}

function searchSnapshot(params: SearchAnalogsParams): SnapshotSource<AnalogSearchResponse> {
  const covered =
    params.modelType === SNAPSHOT_MODEL &&
    (params.distanceMetric ?? "euclidean") === "euclidean" &&
    SNAPSHOT_PROFILES.includes(params.testProfile) &&
    !params.penalizeEstimated &&
    (params.compactTail ?? false) &&
    !hasEntries(params.customIvWeights) &&
    !hasEntries(params.customDvWeights) &&
    !hasEntries(params.customMinSimilarity);
  if (!covered) return { path: null };
  const variant = params.excludeBenchmarks ? "discovery" : "all";
  return {
    path: `search/${snapshotName(params.siteId, params.testProfile, variant)}.json`,
    // The export used no thresholds; apply the requested ones on the same ranked list.
    transform: (data) => {
      const matches = data.matches
        .filter((m) => m.s_ind >= params.minSInd && m.s_dep >= params.minSDep)
        .slice(0, params.limit);
      return { ...data, matches, returned_count: matches.length };
    },
    // The file holds the engine's top 250 without thresholds. When the requested page is full
    // after filtering, it equals the live answer; otherwise only the engine knows the rest.
    exact: (data) => params.limit <= SNAPSHOT_SEARCH_SIZE && data.matches.length >= params.limit,
  };
}

export interface SearchAnalogsParams {
  siteId: string;
  modelType: DecompositionModelType;
  distanceMetric?: DistanceMetricType;
  testProfile: TestProfileType;
  minSInd: number;
  minSDep: number;
  excludeBenchmarks: boolean;
  penalizeEstimated?: boolean;
  limit: number;
  compactTail?: boolean;
  customIvWeights?: Record<string, number>;
  customDvWeights?: Record<string, number>;
  customMinSimilarity?: Record<string, number>;
  signal?: AbortSignal;
}

export function searchAnalogs(params: SearchAnalogsParams): Promise<AnalogSearchResponse> {
  const body = JSON.stringify({
    site_id: params.siteId,
    model_type: params.modelType,
    distance_metric: params.distanceMetric ?? "euclidean",
    test_profile: params.testProfile,
    min_s_ind: params.minSInd,
    min_s_dep: params.minSDep,
    exclude_benchmarks: params.excludeBenchmarks,
    penalize_estimated: params.penalizeEstimated ?? false,
    limit: params.limit,
    compact_tail: params.compactTail ?? false,
    custom_iv_weights: params.customIvWeights,
    custom_dv_weights: params.customDvWeights,
    custom_min_similarity: params.customMinSimilarity,
  });
  return requestJson<AnalogSearchResponse>(
    "/api/v1/analogs/search",
    {
      method: "POST",
      signal: params.signal,
      body,
    },
    `search:${body}`,
    searchSnapshot(params)
  );
}

export interface CompareCellOptions {
  signal?: AbortSignal;
  testProfile?: TestProfileType;
  penalizeEstimated?: boolean;
  customIvWeights?: Record<string, number>;
  customDvWeights?: Record<string, number>;
}

function appendWeightParams(
  params: URLSearchParams,
  options?: Omit<CompareCellOptions, "signal">
): void {
  if (!options) return;
  if (options.testProfile && options.testProfile !== "causal_auto") {
    params.set("test_profile", options.testProfile);
  }
  if (options.penalizeEstimated) {
    params.set("penalize_estimated", "true");
  }
  if (
    options.testProfile === "manual_custom" &&
    options.customIvWeights &&
    Object.keys(options.customIvWeights).length > 0
  ) {
    params.set("iv_weights", JSON.stringify(options.customIvWeights));
  }
  if (
    options.testProfile === "manual_custom" &&
    options.customDvWeights &&
    Object.keys(options.customDvWeights).length > 0
  ) {
    params.set("dv_weights", JSON.stringify(options.customDvWeights));
  }
}

export function compareCellWithSite(
  h3Index: string,
  siteId: string,
  modelType: DecompositionModelType,
  signalOrOptions?: AbortSignal | CompareCellOptions
): Promise<SiteComparisonResponse> {
  const isSignal =
    signalOrOptions != null &&
    ("aborted" in signalOrOptions ||
      (typeof AbortSignal !== "undefined" && signalOrOptions instanceof AbortSignal));
  const options: CompareCellOptions = isSignal
    ? { signal: signalOrOptions as AbortSignal }
    : (signalOrOptions as CompareCellOptions | undefined) ?? {};

  const query = new URLSearchParams({ model_type: modelType });
  appendWeightParams(query, options);
  const url = `/api/v1/analogs/${encodeURIComponent(h3Index)}/compare/${encodeURIComponent(siteId)}?${query.toString()}`;
  const profile = options.testProfile ?? "causal_auto";
  const covered =
    modelType === SNAPSHOT_MODEL &&
    !options.penalizeEstimated &&
    SNAPSHOT_PROFILES.includes(profile);
  return requestJson<SiteComparisonResponse>(url, { signal: options.signal }, `cmp:${url}`, {
    path: covered
      ? `compare/${encodeURIComponent(siteId)}/${profile}/${encodeURIComponent(h3Index)}.json`
      : null,
    exact: true,
  });
}

export async function probeEarthCoordinate(
  lat: number,
  lon: number,
  siteId: string,
  modelType: DecompositionModelType,
  options?: Omit<CompareCellOptions, "signal">
): Promise<SiteComparisonResponse> {
  clearApiCache();
  return requestJson<SiteComparisonResponse>("/api/v1/earth/probe", {
    method: "POST",
    body: JSON.stringify({
      lat,
      lon,
      site_id: siteId,
      model_type: modelType,
      test_profile: options?.testProfile ?? "causal_auto",
      penalize_estimated: options?.penalizeEstimated ?? false,
      custom_iv_weights:
        options?.testProfile === "manual_custom" ? options.customIvWeights : undefined,
      custom_dv_weights:
        options?.testProfile === "manual_custom" ? options.customDvWeights : undefined,
    }),
  });
}

export async function refreshDatasets(): Promise<{ status: string }> {
  clearApiCache();
  return requestJson<{ status: string }>("/api/v1/datasets/refresh", {
    method: "POST",
  });
}

export interface ProbePlanetaryParams {
  body: PlanetaryBody;
  lat: number;
  lon: number;
  modelType: DecompositionModelType;
  distanceMetric?: DistanceMetricType;
  testProfile: TestProfileType;
  minSInd: number;
  minSDep: number;
  excludeBenchmarks: boolean;
  penalizeEstimated?: boolean;
  limit: number;
  customIvWeights?: Record<string, number>;
  customDvWeights?: Record<string, number>;
  customMinSimilarity?: Record<string, number>;
}

export async function probePlanetaryLocation(
  params: ProbePlanetaryParams
): Promise<PlanetaryProbeResponse> {
  clearApiCache();
  return requestJson<PlanetaryProbeResponse>("/api/v1/planetary/probe", {
    method: "POST",
    body: JSON.stringify({
      body: params.body,
      lat: params.lat,
      lon: params.lon,
      model_type: params.modelType,
      distance_metric: params.distanceMetric ?? "euclidean",
      test_profile: params.testProfile,
      min_s_ind: params.minSInd,
      min_s_dep: params.minSDep,
      exclude_benchmarks: params.excludeBenchmarks,
      penalize_estimated: params.penalizeEstimated ?? false,
      limit: params.limit,
      custom_iv_weights: params.customIvWeights,
      custom_dv_weights: params.customDvWeights,
      custom_min_similarity: params.customMinSimilarity,
    }),
  });
}

export function fetchMultiAgencyDatasets(h3Index: string): Promise<MultiAgencyCatalogResponse> {
  const url = `/api/v1/earth/${encodeURIComponent(h3Index)}/datasets`;
  return requestJson<MultiAgencyCatalogResponse>(url, undefined, `datasets:${h3Index}`);
}

export async function refineAnalogCell(
  h3Index: string,
  siteId: string,
  modelType: DecompositionModelType,
  penalizeEstimated = false,
  testProfile: TestProfileType = "causal_auto",
  customIvWeights?: Record<string, number>,
  customDvWeights?: Record<string, number>
): Promise<AnalogRefineResponse> {
  clearApiCache();
  return requestJson<AnalogRefineResponse>("/api/v1/analogs/refine", {
    method: "POST",
    body: JSON.stringify({
      earth_cell_h3: h3Index,
      site_id: siteId,
      model_type: modelType,
      test_profile: testProfile,
      penalize_estimated: penalizeEstimated,
      custom_iv_weights: testProfile === "manual_custom" ? customIvWeights : undefined,
      custom_dv_weights: testProfile === "manual_custom" ? customDvWeights : undefined,
    }),
  });
}

export function fetchAiStatus(): Promise<MissionAiStatusResponse> {
  return requestJson<MissionAiStatusResponse>("/api/v1/ai/status", undefined, undefined, {
    path: "ai-status.json",
  });
}

export async function requestMissionAiAnalysis(
  payload: MissionAiAnalysisRequest,
  signal?: AbortSignal
): Promise<MissionAiAnalysisResponse | null> {
  const url = onBackend("/api/v1/mission/ai-analysis", backendOrder()[0]);
  const response = await fetchApiResponse(url, {
    method: "POST",
    signal,
    body: JSON.stringify(payload),
  });
  if (response.status === 204) {
    return null;
  }
  return (await response.json()) as MissionAiAnalysisResponse;
}

