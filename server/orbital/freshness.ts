import type { FreshnessCategory, FreshnessReport, OrbitalDataResponse } from "../../shared/orbital";

export interface FreshnessThresholds {
  freshMaxSeconds: number;
  agingMaxSeconds: number;
  staleMaxSeconds: number;
  expiredMaxSeconds: number;
}

export const DEFAULT_FRESHNESS_THRESHOLDS: FreshnessThresholds = {
  freshMaxSeconds: 30 * 60, // 30 minutes
  agingMaxSeconds: 4 * 60 * 60, // 4 hours
  staleMaxSeconds: 24 * 60 * 60, // 24 hours
  expiredMaxSeconds: 72 * 60 * 60, // 72 hours
};

/**
 * Classifies orbital element and cache freshness into explicit categories
 * using configurable age thresholds. Never presents stale data as fresh.
 */
export function evaluateFreshness(
  response: OrbitalDataResponse,
  now: Date,
  retrievalTimestamps: { lastSuccessfulRetrieval: string | null; lastAttemptedRetrieval: string | null },
  thresholds: FreshnessThresholds = DEFAULT_FRESHNESS_THRESHOLDS,
): FreshnessReport {
  const warnings: string[] = [];

  if (response.status === "unavailable") {
    warnings.push(response.message ?? "Orbital data provider unavailable.");
    return {
      category: "UNAVAILABLE",
      elementEpoch: null,
      elementAgeSeconds: null,
      lastSuccessfulRetrieval: retrievalTimestamps.lastSuccessfulRetrieval,
      lastAttemptedRetrieval: retrievalTimestamps.lastAttemptedRetrieval,
      cacheAgeSeconds: null,
      providerStatus: "unavailable",
      warnings,
    };
  }

  if (response.status === "error" || !response.element) {
    warnings.push(response.message ?? "Orbital element validation failed.");
    return {
      category: "INVALID",
      elementEpoch: response.element?.epoch ?? null,
      elementAgeSeconds: null,
      lastSuccessfulRetrieval: retrievalTimestamps.lastSuccessfulRetrieval,
      lastAttemptedRetrieval: retrievalTimestamps.lastAttemptedRetrieval,
      cacheAgeSeconds: response.ageSeconds,
      providerStatus: "degraded",
      warnings,
    };
  }

  const epochMs = new Date(response.element.epoch).getTime();
  const elementAgeSeconds = Number.isFinite(epochMs) ? Math.max(0, Math.floor((now.getTime() - epochMs) / 1000)) : null;
  const cacheAgeSeconds = response.ageSeconds;
  const effectiveAge = cacheAgeSeconds ?? elementAgeSeconds ?? 0;

  let category: FreshnessCategory = "FRESH";
  if (response.status === "stale") {
    category = effectiveAge > thresholds.staleMaxSeconds ? "EXPIRED" : "STALE";
    warnings.push("Serving cached orbital elements because the provider was unreachable.");
  } else if (effectiveAge > thresholds.expiredMaxSeconds) {
    category = "EXPIRED";
    warnings.push("Orbital elements exceed maximum recommended age.");
  } else if (effectiveAge > thresholds.staleMaxSeconds) {
    category = "STALE";
    warnings.push("Orbital elements are stale and may have reduced propagation accuracy.");
  } else if (effectiveAge > thresholds.agingMaxSeconds) {
    category = "AGING";
    warnings.push("Orbital elements are aging; a refresh will occur on next TTL expiration.");
  }

  return {
    category,
    elementEpoch: response.element.epoch,
    elementAgeSeconds,
    lastSuccessfulRetrieval: retrievalTimestamps.lastSuccessfulRetrieval ?? response.fetchedAt,
    lastAttemptedRetrieval: retrievalTimestamps.lastAttemptedRetrieval ?? response.fetchedAt,
    cacheAgeSeconds,
    providerStatus: response.status === "stale" ? "degraded" : "available",
    warnings,
  };
}
