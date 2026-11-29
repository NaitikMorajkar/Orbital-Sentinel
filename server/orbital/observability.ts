import type { SystemHealthReport } from "../../shared/orbital";
import type { OrbitalDataService } from "./service";

export interface OrbitalErrorRecord {
  timestamp: string;
  noradId?: string;
  stage: string;
  message: string;
}

const MAX_RECENT_ERRORS = 25;

export class OrbitalObservability {
  private readonly recentErrors: OrbitalErrorRecord[] = [];

  logEvent(event: string, details: Record<string, unknown>) {
    if (process.env.NODE_ENV !== "test") {
      console.info(JSON.stringify({ component: "orbital-intelligence", event, timestamp: new Date().toISOString(), ...details }));
    }
  }

  recordError(stage: string, message: string, noradId?: string) {
    const entry: OrbitalErrorRecord = {
      timestamp: new Date().toISOString(),
      noradId,
      stage,
      message,
    };
    this.recentErrors.unshift(entry);
    if (this.recentErrors.length > MAX_RECENT_ERRORS) {
      this.recentErrors.length = MAX_RECENT_ERRORS;
    }
    this.logEvent("error", { stage, noradId, message });
  }

  getHealthReport(service: OrbitalDataService, supportedSatelliteCount: number): SystemHealthReport {
    const cacheStats = service.getCacheStats();
    const { lastSuccessfulRetrieval } = service.getRetrievalTimestamps();
    const hasRecentError = this.recentErrors.length > 0 && (!lastSuccessfulRetrieval || this.recentErrors[0].timestamp > lastSuccessfulRetrieval);
    const providerAvailability = hasRecentError ? (cacheStats.entries > 0 ? "degraded" : "unavailable") : "available";
    return {
      status: providerAvailability === "available" ? "healthy" : providerAvailability === "degraded" ? "degraded" : "unavailable",
      providerAvailability,
      cacheStats,
      supportedSatelliteCount,
      lastSuccessfulRetrieval,
      recentErrors: [...this.recentErrors],
    };
  }
}

export const orbitalObservability = new OrbitalObservability();
