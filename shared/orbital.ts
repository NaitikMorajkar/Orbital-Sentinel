export type OrbitalDataStatus = "available" | "stale" | "error" | "unavailable";
export type OrbitalElementFormat = "OMM-JSON";
export type OmmRecord = Record<string, unknown>;

export interface OrbitalPosition {
  frame: "TEME";
  propagatedAt: string;
  positionEciKm: { x: number; y: number; z: number };
  velocityEciKmPerSecond: { x: number; y: number; z: number };
  geodetic: { latitudeDeg: number; longitudeDeg: number; heightKm: number };
  source: "satellite.js SGP4/SDP4 propagation";
  interpretation: "illustrative-propagation-from-public-elements";
}

export interface OrbitalElementSummary {
  objectName: string;
  noradId: string;
  epoch: string;
  meanMotionRevPerDay: number;
  eccentricity: number;
  inclinationDeg: number;
  rightAscensionDeg: number;
  argumentOfPerigeeDeg: number;
  meanAnomalyDeg: number;
}

export interface OrbitalDataResponse {
  status: OrbitalDataStatus;
  noradId: string;
  source: { provider: "CelesTrak"; endpoint: string; format: OrbitalElementFormat } | null;
  element: OrbitalElementSummary | null;
  fetchedAt: string | null;
  lastUpdatedAt: string | null;
  ageSeconds: number | null;
  freshness: "fresh" | "stale" | "unknown";
  position: OrbitalPosition | null;
  message: string | null;
  dataBoundary: "public-orbital-elements-not-spacecraft-telemetry";
}

export type FreshnessCategory = "FRESH" | "AGING" | "STALE" | "EXPIRED" | "UNAVAILABLE" | "INVALID";

export interface OrbitalMetrics {
  altitudeKm: number;
  orbitalSpeedKmPerSecond: number;
  orbitalPeriodMinutes: number;
  inclinationDeg: number;
  eccentricity: number;
  meanMotionRevPerDay: number;
}

export interface FreshnessReport {
  category: FreshnessCategory;
  elementEpoch: string | null;
  elementAgeSeconds: number | null;
  lastSuccessfulRetrieval: string | null;
  lastAttemptedRetrieval: string | null;
  cacheAgeSeconds: number | null;
  providerStatus: "available" | "degraded" | "unavailable";
  warnings: string[];
}

export interface OrbitalParameterDelta {
  previousEpoch: string;
  currentEpoch: string;
  meanMotionDeltaRevPerDay: number;
  eccentricityDelta: number;
  inclinationDeltaDeg: number;
  altitudeDeltaKm: number | null;
}

export interface OrbitalAnalytics {
  orbitType: "LEO" | "MEO" | "GEO" | "HEO";
  inclinationClass: "Equatorial" | "Low-Inclination" | "Mid-Inclination" | "Polar / Sun-Synchronous" | "Retrograde";
  eccentricityClass: "Circular" | "Near-Circular" | "Elliptical" | "Highly Elliptical";
  altitudeKm: number;
  orbitalSpeedKmPerSecond: number;
  orbitalPeriodMinutes: number;
  deltaFromPrevious: OrbitalParameterDelta | null;
  methodology: string;
  limitations: string[];
}

export interface OrbitalSnapshot {
  noradId: string;
  epoch: string;
  retrievedAt: string;
  provider: "CelesTrak";
  elements: OrbitalElementSummary;
  position: OrbitalPosition;
  metrics: OrbitalMetrics;
  freshness: FreshnessCategory;
  validationStatus: "valid" | "invalid";
  warnings: string[];
}

export interface OrbitalV2Response {
  noradId: string;
  status: OrbitalDataStatus;
  source: { provider: "CelesTrak"; endpoint: string; format: OrbitalElementFormat } | null;
  element: OrbitalElementSummary | null;
  position: OrbitalPosition | null;
  metrics: OrbitalMetrics | null;
  freshness: FreshnessReport;
  analytics: OrbitalAnalytics | null;
  dataBoundary: "public-orbital-elements-not-spacecraft-telemetry";
}

export interface SatelliteComparisonEntry {
  noradId: string;
  status: OrbitalDataStatus;
  freshness: FreshnessCategory;
  element: OrbitalElementSummary | null;
  position: OrbitalPosition | null;
  metrics: OrbitalMetrics | null;
  warnings: string[];
}

export interface SatellitePairComparison {
  noradIdA: string;
  noradIdB: string;
  separationKm: number;
  relativeSpeedKmPerSecond: number;
  frame: "TEME";
  propagatedAt: string;
  note: string;
}

export interface OrbitalComparisonResult {
  propagatedAt: string;
  satellites: SatelliteComparisonEntry[];
  pairs: SatellitePairComparison[];
  missingOrStaleNoradIds: string[];
  limitations: string[];
}

export interface SystemHealthReport {
  status: "healthy" | "degraded" | "unavailable";
  providerAvailability: "available" | "degraded" | "unavailable";
  cacheStats: {
    entries: number;
    maxEntries: number;
    hits: number;
    misses: number;
  };
  supportedSatelliteCount: number;
  lastSuccessfulRetrieval: string | null;
  recentErrors: Array<{ timestamp: string; noradId?: string; stage: string; message: string }>;
}
