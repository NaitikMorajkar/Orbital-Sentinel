import * as satellite from "satellite.js";
import type { OrbitalDataResponse, OrbitalElementSummary, OrbitalMetrics, OrbitalPosition } from "../../shared/orbital";

export const CELESTRAK_ENDPOINT = "https://celestrak.org/NORAD/elements/gp.php";
const DEFAULT_TTL_MS = 30 * 60 * 1000;
const DEFAULT_STALE_MAX_MS = 24 * 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 250;
const DEFAULT_MAX_CACHE_ENTRIES = 200;

type OmmRecord = Record<string, unknown>;
type Fetcher = typeof fetch;

interface CacheEntry {
  response: OrbitalDataResponse;
  omm: OmmRecord;
  fetchedAtMs: number;
}

export interface OrbitalServiceOptions {
  fetcher?: Fetcher;
  now?: () => Date;
  ttlMs?: number;
  staleMaxMs?: number;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  maxCacheEntries?: number;
}

function numberField(record: OmmRecord, key: string) {
  const raw = record[key];
  if (raw === null || raw === undefined || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function stringField(record: OmmRecord, key: string) {
  return typeof record[key] === "string" && record[key].trim() ? record[key].trim() : null;
}

export function normalizeOmmPayload(payload: unknown, expectedNoradId: string): OmmRecord {
  const records = Array.isArray(payload) ? payload : payload && typeof payload === "object" ? [payload] : [];
  const match = records.find((record) => record && typeof record === "object" && String((record as OmmRecord).NORAD_CAT_ID) === expectedNoradId) as OmmRecord | undefined;
  if (!match) throw new Error(`CelesTrak returned no OMM record for NORAD ${expectedNoradId}`);

  const requiredNumbers = ["NORAD_CAT_ID", "EPOCH", "MEAN_MOTION", "ECCENTRICITY", "INCLINATION", "RA_OF_ASC_NODE", "ARG_OF_PERICENTER", "MEAN_ANOMALY"];
  if (!stringField(match, "EPOCH") || requiredNumbers.slice(2).some((key) => numberField(match, key) === null)) {
    throw new Error("CelesTrak OMM record is missing required propagation fields");
  }
  const epoch = new Date(String(match.EPOCH));
  if (Number.isNaN(epoch.getTime())) throw new Error("CelesTrak OMM epoch is invalid");

  const inclination = numberField(match, "INCLINATION") as number;
  const eccentricity = numberField(match, "ECCENTRICITY") as number;
  const meanMotion = numberField(match, "MEAN_MOTION") as number;
  if (inclination < 0 || inclination > 180) throw new Error("CelesTrak OMM inclination is out of physical range [0, 180]");
  if (eccentricity < 0 || eccentricity >= 1) throw new Error("CelesTrak OMM eccentricity is out of physical range [0, 1)");
  if (meanMotion <= 0 || meanMotion > 25) throw new Error("CelesTrak OMM mean motion is out of physical range (0, 25]");

  return match;
}

export function elementSummary(omm: OmmRecord, noradId: string): OrbitalElementSummary {
  return {
    objectName: stringField(omm, "OBJECT_NAME") ?? `NORAD ${noradId}`,
    noradId,
    epoch: String(omm.EPOCH),
    meanMotionRevPerDay: numberField(omm, "MEAN_MOTION") as number,
    eccentricity: numberField(omm, "ECCENTRICITY") as number,
    inclinationDeg: numberField(omm, "INCLINATION") as number,
    rightAscensionDeg: numberField(omm, "RA_OF_ASC_NODE") as number,
    argumentOfPerigeeDeg: numberField(omm, "ARG_OF_PERICENTER") as number,
    meanAnomalyDeg: numberField(omm, "MEAN_ANOMALY") as number,
  };
}

export function propagateOmm(omm: OmmRecord, at: Date): OrbitalPosition {
  const normalizedOmm: OmmRecord = {
    ...omm,
    BSTAR: numberField(omm, "BSTAR") ?? 0,
    MEAN_MOTION_DOT: numberField(omm, "MEAN_MOTION_DOT") ?? 0,
    MEAN_MOTION_DDOT: numberField(omm, "MEAN_MOTION_DDOT") ?? 0,
  };
  const satrec = satellite.json2satrec(normalizedOmm as Parameters<typeof satellite.json2satrec>[0]);
  const result = satellite.propagate(satrec, at);
  if (!result || typeof result === "boolean" || !result.position || !result.velocity) {
    throw new Error(`satellite.js propagation failed with code ${satrec.error}`);
  }
  const position = result.position;
  const velocity = result.velocity;
  if (!Number.isFinite(position.x) || !Number.isFinite(position.y) || !Number.isFinite(position.z)) {
    throw new Error(`satellite.js propagation produced non-finite coordinates (code ${satrec.error})`);
  }
  const gmst = satellite.gstime(at);
  const geodetic = satellite.eciToGeodetic(position, gmst);
  const positionEciKm = { x: position.x, y: position.y, z: position.z };
  const velocityEciKmPerSecond = { x: velocity.x, y: velocity.y, z: velocity.z };
  return {
    frame: "TEME",
    propagatedAt: at.toISOString(),
    positionEciKm,
    velocityEciKmPerSecond,
    geodetic: {
      latitudeDeg: satellite.degreesLat(geodetic.latitude),
      longitudeDeg: satellite.degreesLong(geodetic.longitude),
      heightKm: geodetic.height,
    },
    source: "satellite.js SGP4/SDP4 propagation",
    interpretation: "illustrative-propagation-from-public-elements",
  };
}

export function computeOrbitalMetrics(element: OrbitalElementSummary, position: OrbitalPosition): OrbitalMetrics {
  const vx = position.velocityEciKmPerSecond.x;
  const vy = position.velocityEciKmPerSecond.y;
  const vz = position.velocityEciKmPerSecond.z;
  const orbitalSpeedKmPerSecond = Math.sqrt(vx * vx + vy * vy + vz * vz);
  const orbitalPeriodMinutes = 1440 / element.meanMotionRevPerDay;
  return {
    altitudeKm: position.geodetic.heightKm,
    orbitalSpeedKmPerSecond,
    orbitalPeriodMinutes,
    inclinationDeg: element.inclinationDeg,
    eccentricity: element.eccentricity,
    meanMotionRevPerDay: element.meanMotionRevPerDay,
  };
}

function baseResponse(noradId: string): OrbitalDataResponse {
  return { status: "unavailable", noradId, source: null, element: null, fetchedAt: null, lastUpdatedAt: null, ageSeconds: null, freshness: "unknown", position: null, message: null, dataBoundary: "public-orbital-elements-not-spacecraft-telemetry" };
}

export class OrbitalDataService {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<OrbitalDataResponse>>();
  private readonly fetcher: Fetcher;
  private readonly now: () => Date;
  private readonly ttlMs: number;
  private readonly staleMaxMs: number;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;
  private readonly maxCacheEntries: number;
  private cacheHits = 0;
  private cacheMisses = 0;
  private lastSuccessfulRetrieval: string | null = null;
  private lastAttemptedRetrieval: string | null = null;

  constructor(options: OrbitalServiceOptions = {}) {
    this.fetcher = options.fetcher ?? fetch;
    this.now = options.now ?? (() => new Date());
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.staleMaxMs = options.staleMaxMs ?? DEFAULT_STALE_MAX_MS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.maxCacheEntries = options.maxCacheEntries ?? DEFAULT_MAX_CACHE_ENTRIES;
  }

  getCacheStats() {
    return {
      entries: this.cache.size,
      maxEntries: this.maxCacheEntries,
      hits: this.cacheHits,
      misses: this.cacheMisses,
    };
  }

  getRetrievalTimestamps() {
    return {
      lastSuccessfulRetrieval: this.lastSuccessfulRetrieval,
      lastAttemptedRetrieval: this.lastAttemptedRetrieval,
    };
  }

  async get(noradId: string): Promise<OrbitalDataResponse> {
    const normalizedNoradId = noradId.trim();
    const now = this.now();
    const cached = this.cache.get(normalizedNoradId);
    if (cached && now.getTime() - cached.fetchedAtMs < this.ttlMs) {
      this.cacheHits += 1;
      return this.withAge(cached.response, now, "available");
    }

    const existingInFlight = this.inFlight.get(normalizedNoradId);
    if (existingInFlight) return existingInFlight;

    this.cacheMisses += 1;
    const promise = this.fetchAndCache(normalizedNoradId, now, cached).finally(() => {
      this.inFlight.delete(normalizedNoradId);
    });
    this.inFlight.set(normalizedNoradId, promise);
    return promise;
  }

  async propagateAt(noradId: string, at: Date): Promise<{ response: OrbitalDataResponse; position: OrbitalPosition | null }> {
    const response = await this.get(noradId);
    if (response.status === "unavailable" || response.status === "error") {
      return { response, position: null };
    }
    const cached = this.cache.get(noradId.trim());
    if (!cached) return { response, position: response.position };
    const position = propagateOmm(cached.omm, at);
    return { response, position };
  }

  private async fetchWithRetries(url: string): Promise<Response> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new Error(`Request timed out after ${this.timeoutMs}ms`)), this.timeoutMs);
      try {
        const response = await this.fetcher(url, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (response.ok) return response;
        if (response.status !== 429 && response.status < 500) {
          throw new Error(`CelesTrak responded with HTTP ${response.status}`);
        }
        lastError = new Error(`CelesTrak responded with HTTP ${response.status}`);
      } catch (error) {
        clearTimeout(timer);
        lastError = error;
      }
      if (attempt < this.maxRetries) {
        const delay = this.retryDelayMs * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Orbital data provider request failed");
  }

  private setCache(noradId: string, entry: CacheEntry) {
    if (!this.cache.has(noradId) && this.cache.size >= this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
    this.cache.set(noradId, entry);
  }

  private async fetchAndCache(normalizedNoradId: string, now: Date, cached?: CacheEntry): Promise<OrbitalDataResponse> {
    this.lastAttemptedRetrieval = now.toISOString();
    try {
      const url = `${CELESTRAK_ENDPOINT}?CATNR=${encodeURIComponent(normalizedNoradId)}&FORMAT=JSON`;
      const response = await this.fetchWithRetries(url);
      const payload = (await response.json()) as unknown;
      const omm = normalizeOmmPayload(payload, normalizedNoradId);
      const fetchedAt = now.toISOString();
      this.lastSuccessfulRetrieval = fetchedAt;
      const result: OrbitalDataResponse = {
        status: "available",
        noradId: normalizedNoradId,
        source: { provider: "CelesTrak", endpoint: url, format: "OMM-JSON" },
        element: elementSummary(omm, normalizedNoradId),
        fetchedAt,
        lastUpdatedAt: fetchedAt,
        ageSeconds: 0,
        freshness: "fresh",
        position: propagateOmm(omm, now),
        message: "Public OMM elements fetched and propagated for illustration; this is not spacecraft telemetry.",
        dataBoundary: "public-orbital-elements-not-spacecraft-telemetry",
      };
      this.setCache(normalizedNoradId, { response: result, omm, fetchedAtMs: now.getTime() });
      return result;
    } catch (error) {
      const reason = error instanceof Error ? error.message : "unknown error";
      if (cached && now.getTime() - cached.fetchedAtMs <= this.staleMaxMs) {
        return this.withAge(cached.response, now, "stale", `Provider unavailable (${reason}); showing cached orbital elements.`);
      }
      const unavailable = baseResponse(normalizedNoradId);
      unavailable.status = "unavailable";
      unavailable.message = `Orbital data provider unavailable: ${reason}`;
      return unavailable;
    }
  }

  private withAge(response: OrbitalDataResponse, now: Date, status: "available" | "stale", message = response.message): OrbitalDataResponse {
    const ageSeconds = response.fetchedAt ? Math.max(0, Math.floor((now.getTime() - new Date(response.fetchedAt).getTime()) / 1000)) : null;
    return { ...response, status, ageSeconds, freshness: status === "stale" ? "stale" : "fresh", message };
  }
}

export const orbitalDataService = new OrbitalDataService();
