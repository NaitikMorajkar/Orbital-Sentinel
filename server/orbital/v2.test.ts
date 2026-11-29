import { describe, expect, it, vi } from "vitest";
import express from "express";
import http from "node:http";
import { OrbitalDataService, normalizeOmmPayload, propagateOmm, computeOrbitalMetrics } from "./service";
import { evaluateFreshness } from "./freshness";
import { analyzeOrbit, classifyEccentricity, classifyInclination, classifyOrbitType } from "./analytics";
import { OrbitalHistoryStore } from "./history";
import { compareSatellites } from "./compare";
import { registerOrbitalV2Routes } from "./v2Router";
import type { OmmRecord, OrbitalDataResponse } from "../../shared/orbital";

const issOmm: OmmRecord = {
  NORAD_CAT_ID: "25544",
  OBJECT_NAME: "ISS (ZARYA)",
  EPOCH: "2026-11-28T00:00:00.000Z",
  MEAN_MOTION: 15.5,
  ECCENTRICITY: 0.0007,
  INCLINATION: 51.64,
  RA_OF_ASC_NODE: 200.0,
  ARG_OF_PERICENTER: 70.0,
  MEAN_ANOMALY: 280.0,
};

const sentinelOmm: OmmRecord = {
  NORAD_CAT_ID: "40697",
  OBJECT_NAME: "SENTINEL-2A",
  EPOCH: "2026-11-28T00:00:00.000Z",
  MEAN_MOTION: 14.3,
  ECCENTRICITY: 0.0001,
  INCLINATION: 98.57,
  RA_OF_ASC_NODE: 45.0,
  ARG_OF_PERICENTER: 90.0,
  MEAN_ANOMALY: 180.0,
};

describe("Orbital Ingestion & Validation V2", () => {
  it("rejects physically implausible inclination, eccentricity, and mean motion", () => {
    expect(() => normalizeOmmPayload([{ ...issOmm, INCLINATION: 195 }], "25544")).toThrow("inclination");
    expect(() => normalizeOmmPayload([{ ...issOmm, ECCENTRICITY: 1.2 }], "25544")).toThrow("eccentricity");
    expect(() => normalizeOmmPayload([{ ...issOmm, MEAN_MOTION: -1 }], "25544")).toThrow("mean motion");
  });

  it("deduplicates concurrent in-flight requests for the same NORAD ID", async () => {
    const fetcher = vi.fn().mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return { ok: true, json: async () => [issOmm] };
    });
    const service = new OrbitalDataService({ fetcher, maxRetries: 0 });
    const [r1, r2, r3] = await Promise.all([service.get("25544"), service.get("25544"), service.get("25544")]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(r1.status).toBe("available");
    expect(r2.element?.noradId).toBe("25544");
    expect(r3.element?.noradId).toBe("25544");
  });

  it("retries on 429 rate limit and succeeds on subsequent attempt", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 429 })
      .mockResolvedValueOnce({ ok: true, json: async () => [issOmm] });
    const service = new OrbitalDataService({ fetcher, maxRetries: 1, retryDelayMs: 5 });
    const result = await service.get("25544");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result.status).toBe("available");
  });
});

describe("Freshness Engine", () => {
  const baseAvailable = (ageSeconds: number, status: "available" | "stale" = "available"): OrbitalDataResponse => ({
    status,
    noradId: "25544",
    source: { provider: "CelesTrak", endpoint: "https://celestrak.org", format: "OMM-JSON" },
    element: {
      objectName: "ISS (ZARYA)",
      noradId: "25544",
      epoch: "2026-11-28T00:00:00.000Z",
      meanMotionRevPerDay: 15.5,
      eccentricity: 0.0007,
      inclinationDeg: 51.64,
      rightAscensionDeg: 200,
      argumentOfPerigeeDeg: 70,
      meanAnomalyDeg: 280,
    },
    fetchedAt: "2026-11-28T00:00:00.000Z",
    lastUpdatedAt: "2026-11-28T00:00:00.000Z",
    ageSeconds,
    freshness: status === "stale" ? "stale" : "fresh",
    position: null,
    message: null,
    dataBoundary: "public-orbital-elements-not-spacecraft-telemetry",
  });

  it("classifies FRESH, AGING, STALE, EXPIRED, and UNAVAILABLE", () => {
    const now = new Date("2026-11-28T00:10:00.000Z");
    const ts = { lastSuccessfulRetrieval: now.toISOString(), lastAttemptedRetrieval: now.toISOString() };
    expect(evaluateFreshness(baseAvailable(300), now, ts).category).toBe("FRESH");
    expect(evaluateFreshness(baseAvailable(5 * 3600), now, ts).category).toBe("AGING");
    expect(evaluateFreshness(baseAvailable(3600, "stale"), now, ts).category).toBe("STALE");
    expect(evaluateFreshness(baseAvailable(80 * 3600), now, ts).category).toBe("EXPIRED");
    expect(evaluateFreshness({ ...baseAvailable(0), status: "unavailable", element: null }, now, ts).category).toBe("UNAVAILABLE");
  });
});

describe("Orbital Analytics & History", () => {
  it("classifies orbit regimes, inclinations, and eccentricities", () => {
    expect(classifyOrbitType(420, 0.0007)).toBe("LEO");
    expect(classifyOrbitType(20200, 0.01)).toBe("MEO");
    expect(classifyOrbitType(35786, 0.0002)).toBe("GEO");
    expect(classifyOrbitType(500, 0.7)).toBe("HEO");
    expect(classifyInclination(98.57)).toBe("Polar / Sun-Synchronous");
    expect(classifyEccentricity(0.0007)).toBe("Circular");
  });

  it("records deduplicated snapshots and computes parameter deltas", () => {
    const store = new OrbitalHistoryStore(2);
    const pos = propagateOmm(issOmm, new Date("2026-11-28T01:00:00.000Z"));
    const el1 = {
      objectName: "ISS (ZARYA)",
      noradId: "25544",
      epoch: "2026-11-27T00:00:00.000Z",
      meanMotionRevPerDay: 15.49,
      eccentricity: 0.0007,
      inclinationDeg: 51.64,
      rightAscensionDeg: 200,
      argumentOfPerigeeDeg: 70,
      meanAnomalyDeg: 280,
    };
    const m1 = computeOrbitalMetrics(el1, pos);
    expect(store.record({ noradId: "25544", epoch: el1.epoch, retrievedAt: "2026-11-27T01:00:00.000Z", provider: "CelesTrak", elements: el1, position: pos, metrics: m1, freshness: "FRESH", validationStatus: "valid", warnings: [] })).toBe(true);
    expect(store.record({ noradId: "25544", epoch: el1.epoch, retrievedAt: "2026-11-27T02:00:00.000Z", provider: "CelesTrak", elements: el1, position: pos, metrics: m1, freshness: "FRESH", validationStatus: "valid", warnings: [] })).toBe(false);

    const el2 = { ...el1, epoch: "2026-11-28T00:00:00.000Z", meanMotionRevPerDay: 15.5 };
    const analytics = analyzeOrbit(el2, pos, store.getLatest("25544"));
    expect(analytics.orbitType).toBe("LEO");
    expect(analytics.deltaFromPrevious?.meanMotionDeltaRevPerDay).toBeCloseTo(0.01, 6);
  });
});

describe("Multi-Satellite Comparison", () => {
  it("propagates multiple satellites to a common timestamp and computes separation", async () => {
    const fetcher = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("25544")) return { ok: true, json: async () => [issOmm] };
      if (url.includes("40697")) return { ok: true, json: async () => [sentinelOmm] };
      return { ok: false, status: 404 };
    });
    const service = new OrbitalDataService({ fetcher, maxRetries: 0 });
    const result = await compareSatellites(["25544", "40697", "99999"], new Date("2026-11-28T01:00:00.000Z"), service);
    expect(result.satellites).toHaveLength(3);
    expect(result.pairs).toHaveLength(1);
    expect(result.pairs[0].separationKm).toBeGreaterThan(0);
    expect(result.missingOrStaleNoradIds).toContain("99999");
  });
});

describe("Orbital V2 API Router", () => {
  it("validates NORAD IDs and exposes system-health and compare endpoints", async () => {
    const app = express();
    registerOrbitalV2Routes(app);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;
    try {
      const healthRes = await fetch(`${base}/api/v2/orbital/system-health`);
      expect(healthRes.status).toBe(200);
      const health = (await healthRes.json()) as { status: string; supportedSatelliteCount: number };
      expect(health.supportedSatelliteCount).toBeGreaterThan(0);

      const badId = await fetch(`${base}/api/v2/orbital/not-a-norad`);
      expect(badId.status).toBe(400);

      const badCompare = await fetch(`${base}/api/v2/orbital/compare`);
      expect(badCompare.status).toBe(400);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
