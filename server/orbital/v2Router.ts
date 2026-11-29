import type { Express, Request, Response } from "express";
import type { OrbitalSnapshot, OrbitalV2Response } from "../../shared/orbital";
import { SATELLITES } from "../../shared/satellites";
import { analyzeOrbit } from "./analytics";
import { compareSatellites } from "./compare";
import { evaluateFreshness } from "./freshness";
import { orbitalHistoryStore } from "./history";
import { orbitalObservability } from "./observability";
import { computeOrbitalMetrics, orbitalDataService } from "./service";

const NORAD_ID_PATTERN = /^\d{1,9}$/;

function parseNoradId(raw: string): string | null {
  const trimmed = raw.trim();
  return NORAD_ID_PATTERN.test(trimmed) ? trimmed : null;
}

function parseTimestamp(raw: unknown): Date | null {
  if (raw === undefined || raw === null || raw === "") return new Date();
  if (typeof raw !== "string") return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function registerOrbitalV2Routes(app: Express) {
  app.get("/api/v2/orbital/system-health", (_req: Request, res: Response) => {
    const report = orbitalObservability.getHealthReport(orbitalDataService, SATELLITES.length);
    return res.status(report.status === "unavailable" ? 503 : 200).json(report);
  });

  app.get("/api/v2/orbital/compare", async (req: Request, res: Response) => {
    const rawIds = typeof req.query.noradIds === "string" ? req.query.noradIds : "";
    const ids = rawIds.split(",").map((id) => id.trim()).filter(Boolean);
    if (ids.length === 0) {
      return res.status(400).json({ error: "Query parameter 'noradIds' is required (comma-separated NORAD IDs)" });
    }
    if (ids.length > 10) {
      return res.status(400).json({ error: "At most 10 NORAD IDs may be compared in a single request" });
    }
    if (ids.some((id) => !NORAD_ID_PATTERN.test(id))) {
      return res.status(400).json({ error: "All NORAD IDs must be 1 to 9 digits" });
    }
    const at = parseTimestamp(req.query.at);
    if (!at) {
      return res.status(400).json({ error: "Invalid 'at' ISO timestamp" });
    }
    const result = await compareSatellites(ids, at, orbitalDataService);
    return res.json(result);
  });

  app.get("/api/v2/orbital/:noradId", async (req: Request, res: Response) => {
    const noradId = parseNoradId(req.params.noradId);
    if (!noradId) return res.status(400).json({ error: "Invalid NORAD catalog ID" });

    const response = await orbitalDataService.get(noradId);
    const now = new Date();
    const freshness = evaluateFreshness(response, now, orbitalDataService.getRetrievalTimestamps());
    const metrics = response.element && response.position ? computeOrbitalMetrics(response.element, response.position) : null;

    if (response.element && response.position && metrics) {
      const snapshot: OrbitalSnapshot = {
        noradId,
        epoch: response.element.epoch,
        retrievedAt: response.fetchedAt ?? now.toISOString(),
        provider: "CelesTrak",
        elements: response.element,
        position: response.position,
        metrics,
        freshness: freshness.category,
        validationStatus: "valid",
        warnings: freshness.warnings,
      };
      orbitalHistoryStore.record(snapshot);
    } else if (response.status === "unavailable") {
      orbitalObservability.recordError("ingest", response.message ?? "Provider unavailable", noradId);
    }

    const previous = response.element ? orbitalHistoryStore.getPrevious(noradId, response.element.epoch) : null;
    const analytics = response.element && response.position ? analyzeOrbit(response.element, response.position, previous) : null;

    const payload: OrbitalV2Response = {
      noradId,
      status: response.status,
      source: response.source,
      element: response.element,
      position: response.position,
      metrics,
      freshness,
      analytics,
      dataBoundary: "public-orbital-elements-not-spacecraft-telemetry",
    };
    return res.status(response.status === "unavailable" ? 503 : 200).json(payload);
  });

  app.get("/api/v2/orbital/:noradId/history", (req: Request, res: Response) => {
    const noradId = parseNoradId(req.params.noradId);
    if (!noradId) return res.status(400).json({ error: "Invalid NORAD catalog ID" });
    const rawLimit = Number(req.query.limit ?? 20);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(Math.floor(rawLimit), 50)) : 20;
    const snapshots = orbitalHistoryStore.getHistory(noradId, limit);
    return res.json({ noradId, count: snapshots.length, snapshots });
  });

  app.get("/api/v2/orbital/:noradId/propagate", async (req: Request, res: Response) => {
    const noradId = parseNoradId(req.params.noradId);
    if (!noradId) return res.status(400).json({ error: "Invalid NORAD catalog ID" });
    const at = parseTimestamp(req.query.at);
    if (!at) return res.status(400).json({ error: "Invalid 'at' ISO timestamp" });

    const { response, position } = await orbitalDataService.propagateAt(noradId, at);
    if (response.status === "unavailable" || !position || !response.element) {
      return res.status(503).json({ error: response.message ?? "Orbital data unavailable", noradId });
    }
    const metrics = computeOrbitalMetrics(response.element, position);
    return res.json({
      noradId,
      propagatedAt: at.toISOString(),
      elementEpoch: response.element.epoch,
      position,
      metrics,
      dataBoundary: "public-orbital-elements-not-spacecraft-telemetry",
    });
  });

  app.get("/api/v2/orbital/:noradId/analytics", async (req: Request, res: Response) => {
    const noradId = parseNoradId(req.params.noradId);
    if (!noradId) return res.status(400).json({ error: "Invalid NORAD catalog ID" });
    const response = await orbitalDataService.get(noradId);
    if (response.status === "unavailable" || !response.element || !response.position) {
      return res.status(503).json({ error: response.message ?? "Orbital data unavailable", noradId });
    }
    const previous = orbitalHistoryStore.getPrevious(noradId, response.element.epoch);
    const analytics = analyzeOrbit(response.element, response.position, previous);
    return res.json({
      noradId,
      elementEpoch: response.element.epoch,
      analytics,
      dataBoundary: "public-orbital-elements-not-spacecraft-telemetry",
    });
  });
}
