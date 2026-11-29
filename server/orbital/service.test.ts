import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { OrbitalDataService, normalizeOmmPayload, elementSummary, propagateOmm } from "./service";
import type { OrbitalDataResponse, OrbitalElementSummary, OrbitalPosition, OmmRecord } from "../../shared/orbital";

// CelesTrak OMM format - this matches what satellite.js expects
const mockOmmRecord: OmmRecord = {
  NORAD_CAT_ID: "25544",
  OBJECT_NAME: "ISS (ZARYA)",
  OBJECT_ID: "1998-067A",
  EPOCH: "2026-11-27T12:00:00.000Z",
  MEAN_MOTION: 15.5428,
  ECCENTRICITY: 0.000123,
  INCLINATION: 51.6412,
  RA_OF_ASC_NODE: 123.4567,
  ARG_OF_PERICENTER: 45.6789,
  MEAN_ANOMALY: 78.9012,
  EPHEMERIS_TYPE: 0,
  CLASSIFICATION: "U",
  ELEMENT_SET_NO: 999,
  REV_AT_EPOCH: 12345,
  BSTAR: 0.0001,
  MEAN_MOTION_DOT: 0.000001,
  MEAN_MOTION_DDOT: 0,
};

const mockOmmPayload = [mockOmmRecord];

describe("normalizeOmmPayload", () => {
  it("finds the matching NORAD record in an array", () => {
    const result = normalizeOmmPayload(mockOmmPayload, "25544");
    expect(result.NORAD_CAT_ID).toBe("25544");
    expect(result.OBJECT_NAME).toBe("ISS (ZARYA)");
  });

  it("throws when no matching NORAD ID is found", () => {
    expect(() => normalizeOmmPayload(mockOmmPayload, "99999")).toThrow("CelesTrak returned no OMM record for NORAD 99999");
  });

  it("throws when required propagation fields are missing", () => {
    const incomplete = [{ ...mockOmmRecord, MEAN_MOTION: "not-a-number" }];
    expect(() => normalizeOmmPayload(incomplete, "25544")).toThrow("CelesTrak OMM record is missing required propagation fields");
  });

  it("throws when epoch is invalid", () => {
    const invalidEpoch = [{ ...mockOmmRecord, EPOCH: "not-a-date" }];
    expect(() => normalizeOmmPayload(invalidEpoch, "25544")).toThrow("CelesTrak OMM epoch is invalid");
  });

  it("handles single object payload (not array)", () => {
    const result = normalizeOmmPayload(mockOmmRecord, "25544");
    expect(result.NORAD_CAT_ID).toBe("25544");
  });
});

describe("elementSummary", () => {
  it("extracts all required orbital elements from OMM record", () => {
    const summary = elementSummary(mockOmmRecord, "25544");
    expect(summary.noradId).toBe("25544");
    expect(summary.objectName).toBe("ISS (ZARYA)");
    expect(summary.epoch).toBe("2026-11-27T12:00:00.000Z");
    expect(summary.meanMotionRevPerDay).toBe(15.5428);
    expect(summary.eccentricity).toBe(0.000123);
    expect(summary.inclinationDeg).toBe(51.6412);
    expect(summary.rightAscensionDeg).toBe(123.4567);
    expect(summary.argumentOfPerigeeDeg).toBe(45.6789);
    expect(summary.meanAnomalyDeg).toBe(78.9012);
  });

  it("falls back to NORAD ID when object name is missing", () => {
    const recordWithoutName = { ...mockOmmRecord, OBJECT_NAME: undefined };
    const summary = elementSummary(recordWithoutName, "25544");
    expect(summary.objectName).toBe("NORAD 25544");
  });
});

describe("propagateOmm", () => {
  it("returns a valid OrbitalPosition with TEME frame", () => {
    const position = propagateOmm(mockOmmRecord, new Date("2026-11-27T12:00:00.000Z"));
    expect(position.frame).toBe("TEME");
    expect(position.propagatedAt).toBe("2026-11-27T12:00:00.000Z");
    expect(position.source).toBe("satellite.js SGP4/SDP4 propagation");
    expect(position.interpretation).toBe("illustrative-propagation-from-public-elements");
    expect(position.positionEciKm).toHaveProperty("x");
    expect(position.positionEciKm).toHaveProperty("y");
    expect(position.positionEciKm).toHaveProperty("z");
    expect(position.velocityEciKmPerSecond).toHaveProperty("x");
    expect(position.velocityEciKmPerSecond).toHaveProperty("y");
    expect(position.velocityEciKmPerSecond).toHaveProperty("z");
    expect(position.geodetic).toHaveProperty("latitudeDeg");
    expect(position.geodetic).toHaveProperty("longitudeDeg");
    expect(position.geodetic).toHaveProperty("heightKm");
  });

  it("propagates to different positions at different times", () => {
    const t1 = new Date("2026-11-27T12:00:00.000Z");
    const t2 = new Date("2026-11-27T13:00:00.000Z");
    const p1 = propagateOmm(mockOmmRecord, t1);
    const p2 = propagateOmm(mockOmmRecord, t2);
    expect(p1.positionEciKm.x).not.toBe(p2.positionEciKm.x);
    expect(p1.positionEciKm.y).not.toBe(p2.positionEciKm.y);
    expect(p1.positionEciKm.z).not.toBe(p2.positionEciKm.z);
  });
});

describe("OrbitalDataService", () => {
  let service: OrbitalDataService;
  let mockFetcher: ReturnType<typeof vi.fn>;
  let nowFn: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetcher = vi.fn();
    nowFn = vi.fn(() => new Date("2026-11-27T12:00:00.000Z"));
    service = new OrbitalDataService({ fetcher: mockFetcher, now: nowFn, ttlMs: 30 * 60 * 1000, staleMaxMs: 24 * 60 * 60 * 1000, maxRetries: 0 });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it("fetches and caches orbital data on first request", async () => {
    mockFetcher.mockResolvedValueOnce({
      ok: true,
      json: async () => mockOmmPayload,
    });

    const result = await service.get("25544");

    expect(result.status).toBe("available");
    expect(result.noradId).toBe("25544");
    expect(result.source?.provider).toBe("CelesTrak");
    expect(result.element).toBeDefined();
    expect(result.element?.noradId).toBe("25544");
    expect(result.position).toBeDefined();
    expect(result.freshness).toBe("fresh");
    expect(result.ageSeconds).toBe(0);
    expect(mockFetcher).toHaveBeenCalledTimes(1);
  });

  it("returns cached data within TTL without re-fetching", async () => {
    mockFetcher.mockResolvedValueOnce({
      ok: true,
      json: async () => mockOmmPayload,
    });

    await service.get("25544");
    mockFetcher.mockClear();
    nowFn.mockReturnValueOnce(new Date("2026-11-27T12:15:00.000Z"));

    const result = await service.get("25544");

    expect(result.status).toBe("available");
    expect(result.ageSeconds).toBe(900);
    expect(result.freshness).toBe("fresh");
    expect(mockFetcher).not.toHaveBeenCalled();
  });

  it("refetches data after TTL expires", async () => {
    mockFetcher
      .mockResolvedValueOnce({ ok: true, json: async () => mockOmmPayload })
      .mockResolvedValueOnce({ ok: true, json: async () => mockOmmPayload });

    await service.get("25544");
    mockFetcher.mockClear();
    nowFn.mockReturnValueOnce(new Date("2026-11-27T12:31:00.000Z"));

    const result = await service.get("25544");

    expect(result.status).toBe("available");
    expect(mockFetcher).toHaveBeenCalledTimes(1);
  });

  it("returns stale cached data when fetch fails but within staleMaxMs", async () => {
    mockFetcher.mockResolvedValueOnce({ ok: true, json: async () => mockOmmPayload });
    await service.get("25544");

    mockFetcher.mockRejectedValueOnce(new Error("Network error"));
    nowFn.mockReturnValueOnce(new Date("2026-11-27T18:00:00.000Z"));

    const result = await service.get("25544");

    expect(result.status).toBe("stale");
    expect(result.freshness).toBe("stale");
    expect(result.message).toContain("Network error");
  });

  it("returns unavailable when fetch fails and cache is stale", async () => {
    mockFetcher.mockResolvedValueOnce({ ok: true, json: async () => mockOmmPayload });
    await service.get("25544");

    mockFetcher.mockRejectedValueOnce(new Error("Network error"));
    nowFn.mockReturnValueOnce(new Date("2026-11-28T13:00:00.000Z"));

    const result = await service.get("25544");

    expect(result.status).toBe("unavailable");
    expect(result.message).toContain("Network error");
  });

  it("returns unavailable when HTTP response is not ok", async () => {
    mockFetcher.mockResolvedValueOnce({ ok: false, status: 404 });

    const result = await service.get("25544");

    expect(result.status).toBe("unavailable");
    expect(result.message).toContain("HTTP 404");
  });

  it("includes data boundary in all responses", async () => {
    mockFetcher.mockResolvedValueOnce({ ok: true, json: async () => mockOmmPayload });
    const result = await service.get("25544");
    expect(result.dataBoundary).toBe("public-orbital-elements-not-spacecraft-telemetry");

    mockFetcher.mockRejectedValueOnce(new Error("Network error"));
    nowFn.mockReturnValueOnce(new Date("2026-11-28T13:00:00.000Z"));
    const unavailable = await service.get("25544");
    expect(unavailable.dataBoundary).toBe("public-orbital-elements-not-spacecraft-telemetry");
  });

  it("trims NORAD ID whitespace", async () => {
    mockFetcher.mockResolvedValueOnce({ ok: true, json: async () => mockOmmPayload });
    const result = await service.get("  25544  ");
    expect(result.noradId).toBe("25544");
  });

  it("caches separate entries per NORAD ID", async () => {
    mockFetcher
      .mockResolvedValueOnce({ ok: true, json: async () => mockOmmPayload })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ ...mockOmmRecord, NORAD_CAT_ID: "39084" }] });

    await service.get("25544");
    await service.get("39084");

    expect(mockFetcher).toHaveBeenCalledTimes(2);
    const r1 = await service.get("25544");
    const r2 = await service.get("39084");
    expect(r1.noradId).toBe("25544");
    expect(r2.noradId).toBe("39084");
  });
});