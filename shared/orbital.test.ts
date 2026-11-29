import { describe, expect, it } from "vitest";
import type { OrbitalDataResponse, OrbitalElementSummary, OrbitalPosition } from "./orbital";

describe("Orbital data contracts", () => {
  it("defines the OrbitalDataResponse status union correctly", () => {
    const statuses: OrbitalDataResponse["status"][] = ["available", "stale", "error", "unavailable"];
    expect(statuses).toHaveLength(4);
  });

  it("includes all required fields in OrbitalElementSummary", () => {
    const element: OrbitalElementSummary = {
      objectName: "TEST SATELLITE",
      noradId: "25544",
      epoch: "2026-11-27T12:00:00.000Z",
      meanMotionRevPerDay: 15.5,
      eccentricity: 0.0001,
      inclinationDeg: 51.6,
      rightAscensionDeg: 123.4,
      argumentOfPerigeeDeg: 45.6,
      meanAnomalyDeg: 78.9,
    };
    expect(element.noradId).toBe("25544");
    expect(element.meanMotionRevPerDay).toBeGreaterThan(0);
  });

  it("includes all required fields in OrbitalPosition with correct frame and source", () => {
    const position: OrbitalPosition = {
      frame: "TEME",
      propagatedAt: "2026-11-27T12:00:00.000Z",
      positionEciKm: { x: 1000, y: 2000, z: 3000 },
      velocityEciKmPerSecond: { x: 1.5, y: 2.5, z: 3.5 },
      geodetic: { latitudeDeg: 10.5, longitudeDeg: -20.3, heightKm: 400 },
      source: "satellite.js SGP4/SDP4 propagation",
      interpretation: "illustrative-propagation-from-public-elements",
    };
    expect(position.frame).toBe("TEME");
    expect(position.source).toContain("SGP4");
    expect(position.interpretation).toContain("illustrative");
  });

  it("enforces data boundary declaration in OrbitalDataResponse", () => {
    const response: OrbitalDataResponse = {
      status: "available",
      noradId: "25544",
      source: { provider: "CelesTrak", endpoint: "https://celestrak.org/...", format: "OMM-JSON" },
      element: {
        objectName: "ISS (ZARYA)",
        noradId: "25544",
        epoch: "2026-11-27T12:00:00.000Z",
        meanMotionRevPerDay: 15.5,
        eccentricity: 0.0001,
        inclinationDeg: 51.6,
        rightAscensionDeg: 123.4,
        argumentOfPerigeeDeg: 45.6,
        meanAnomalyDeg: 78.9,
      },
      fetchedAt: "2026-11-27T12:00:00.000Z",
      lastUpdatedAt: "2026-11-27T12:00:00.000Z",
      ageSeconds: 0,
      freshness: "fresh",
      position: {
        frame: "TEME",
        propagatedAt: "2026-11-27T12:00:00.000Z",
        positionEciKm: { x: 1000, y: 2000, z: 3000 },
        velocityEciKmPerSecond: { x: 1.5, y: 2.5, z: 3.5 },
        geodetic: { latitudeDeg: 10.5, longitudeDeg: -20.3, heightKm: 400 },
        source: "satellite.js SGP4/SDP4 propagation",
        interpretation: "illustrative-propagation-from-public-elements",
      },
      message: "Public OMM elements fetched and propagated for illustration; this is not spacecraft telemetry.",
      dataBoundary: "public-orbital-elements-not-spacecraft-telemetry",
    };
    expect(response.dataBoundary).toBe("public-orbital-elements-not-spacecraft-telemetry");
    expect(response.message).toContain("not spacecraft telemetry");
  });
});