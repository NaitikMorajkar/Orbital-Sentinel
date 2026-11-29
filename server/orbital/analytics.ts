import type {
  OrbitalAnalytics,
  OrbitalElementSummary,
  OrbitalParameterDelta,
  OrbitalPosition,
  OrbitalSnapshot,
} from "../../shared/orbital";
import { computeOrbitalMetrics } from "./service";

/**
 * Classifies orbit regime using documented altitude and eccentricity thresholds:
 * - HEO: eccentricity >= 0.25
 * - LEO: altitude < 2,000 km
 * - MEO: 2,000 km <= altitude < 35,000 km
 * - GEO: altitude >= 35,000 km
 */
export function classifyOrbitType(altitudeKm: number, eccentricity: number): OrbitalAnalytics["orbitType"] {
  if (eccentricity >= 0.25) return "HEO";
  if (altitudeKm < 2000) return "LEO";
  if (altitudeKm < 35000) return "MEO";
  return "GEO";
}

export function classifyInclination(inclinationDeg: number): OrbitalAnalytics["inclinationClass"] {
  if (inclinationDeg < 5) return "Equatorial";
  if (inclinationDeg < 30) return "Low-Inclination";
  if (inclinationDeg < 80) return "Mid-Inclination";
  if (inclinationDeg <= 105) return "Polar / Sun-Synchronous";
  return "Retrograde";
}

export function classifyEccentricity(eccentricity: number): OrbitalAnalytics["eccentricityClass"] {
  if (eccentricity < 0.001) return "Circular";
  if (eccentricity < 0.01) return "Near-Circular";
  if (eccentricity < 0.25) return "Elliptical";
  return "Highly Elliptical";
}

export function computeParameterDelta(
  current: OrbitalElementSummary,
  currentAltitudeKm: number,
  previous?: OrbitalSnapshot | null,
): OrbitalParameterDelta | null {
  if (!previous) return null;
  return {
    previousEpoch: previous.epoch,
    currentEpoch: current.epoch,
    meanMotionDeltaRevPerDay: Number((current.meanMotionRevPerDay - previous.elements.meanMotionRevPerDay).toFixed(8)),
    eccentricityDelta: Number((current.eccentricity - previous.elements.eccentricity).toFixed(8)),
    inclinationDeltaDeg: Number((current.inclinationDeg - previous.elements.inclinationDeg).toFixed(6)),
    altitudeDeltaKm: Number((currentAltitudeKm - previous.metrics.altitudeKm).toFixed(3)),
  };
}

export function analyzeOrbit(
  element: OrbitalElementSummary,
  position: OrbitalPosition,
  previousSnapshot?: OrbitalSnapshot | null,
): OrbitalAnalytics {
  const metrics = computeOrbitalMetrics(element, position);
  return {
    orbitType: classifyOrbitType(metrics.altitudeKm, element.eccentricity),
    inclinationClass: classifyInclination(element.inclinationDeg),
    eccentricityClass: classifyEccentricity(element.eccentricity),
    altitudeKm: Number(metrics.altitudeKm.toFixed(3)),
    orbitalSpeedKmPerSecond: Number(metrics.orbitalSpeedKmPerSecond.toFixed(4)),
    orbitalPeriodMinutes: Number(metrics.orbitalPeriodMinutes.toFixed(3)),
    deltaFromPrevious: computeParameterDelta(element, metrics.altitudeKm, previousSnapshot),
    methodology: "Derived from public CelesTrak OMM elements and satellite.js SGP4/SDP4 TEME state vectors.",
    limitations: [
      "Public TLE/OMM elements have limited spatial accuracy (typically ~1 km at epoch) and degrade over time.",
      "Derived analytics are illustrative estimates and do not represent live spacecraft telemetry or operational health.",
    ],
  };
}
