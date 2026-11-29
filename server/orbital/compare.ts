import type {
  OrbitalComparisonResult,
  SatelliteComparisonEntry,
  SatellitePairComparison,
} from "../../shared/orbital";
import { computeOrbitalMetrics, type OrbitalDataService } from "./service";
import { evaluateFreshness } from "./freshness";

const MAX_COMPARE_SATELLITES = 10;

/**
 * Compares multiple satellites propagated to a common timestamp in the TEME frame.
 * Enforces a bounded satellite count and flags missing or stale records.
 */
export async function compareSatellites(
  noradIds: string[],
  at: Date,
  service: OrbitalDataService,
): Promise<OrbitalComparisonResult> {
  const uniqueIds = Array.from(new Set(noradIds.map((id) => id.trim()).filter(Boolean))).slice(0, MAX_COMPARE_SATELLITES);
  const now = new Date();
  const timestamps = service.getRetrievalTimestamps();

  const entries: SatelliteComparisonEntry[] = await Promise.all(
    uniqueIds.map(async (noradId) => {
      const { response, position } = await service.propagateAt(noradId, at);
      const freshness = evaluateFreshness(response, now, timestamps);
      const metrics = response.element && position ? computeOrbitalMetrics(response.element, position) : null;
      return {
        noradId,
        status: response.status,
        freshness: freshness.category,
        element: response.element,
        position,
        metrics,
        warnings: freshness.warnings,
      };
    }),
  );

  const pairs: SatellitePairComparison[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const a = entries[i];
      const b = entries[j];
      if (!a.position || !b.position) continue;
      const dx = a.position.positionEciKm.x - b.position.positionEciKm.x;
      const dy = a.position.positionEciKm.y - b.position.positionEciKm.y;
      const dz = a.position.positionEciKm.z - b.position.positionEciKm.z;
      const dvx = a.position.velocityEciKmPerSecond.x - b.position.velocityEciKmPerSecond.x;
      const dvy = a.position.velocityEciKmPerSecond.y - b.position.velocityEciKmPerSecond.y;
      const dvz = a.position.velocityEciKmPerSecond.z - b.position.velocityEciKmPerSecond.z;
      pairs.push({
        noradIdA: a.noradId,
        noradIdB: b.noradId,
        separationKm: Number(Math.sqrt(dx * dx + dy * dy + dz * dz).toFixed(3)),
        relativeSpeedKmPerSecond: Number(Math.sqrt(dvx * dvx + dvy * dvy + dvz * dvz).toFixed(4)),
        frame: "TEME",
        propagatedAt: at.toISOString(),
        note: "Illustrative TEME separation from public OMM elements; not a conjunction assessment or collision risk.",
      });
    }
  }

  const missingOrStaleNoradIds = entries
    .filter((entry) => entry.freshness !== "FRESH" && entry.freshness !== "AGING")
    .map((entry) => entry.noradId);

  return {
    propagatedAt: at.toISOString(),
    satellites: entries,
    pairs,
    missingOrStaleNoradIds,
    limitations: [
      "All positions are propagated from public CelesTrak OMM elements using SGP4/SDP4 in the TEME frame.",
      "Public TLE/OMM elements lack covariance data and should never be used as a confirmed collision risk assessment.",
    ],
  };
}
