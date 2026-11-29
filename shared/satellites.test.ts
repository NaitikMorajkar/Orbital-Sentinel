import { describe, expect, it } from "vitest";
import { SATELLITES, filterSatellites, searchSatellites } from "./satellites";

describe("Orbital Sentinel satellite catalogue", () => {
  it("finds profiles by name, NORAD ID, category, and operator", () => {
    expect(searchSatellites("landsat").map((satellite) => satellite.slug)).toEqual(["landsat-8"]);
    expect(searchSatellites("39084").map((satellite) => satellite.name)).toEqual(["Landsat 8"]);
    expect(searchSatellites("radar earth observation").map((satellite) => satellite.slug)).toEqual(["sentinel-1a"]);
    expect(searchSatellites("NASA").length).toBeGreaterThanOrEqual(2);
    expect(filterSatellites({ category: "Space science" }).map((satellite) => satellite.slug)).toEqual(["hubble-space-telescope"]);
    expect(filterSatellites({ operator: "NASA" }).length).toBeGreaterThanOrEqual(3);
  });

  it("keeps every curated profile source-labelled and simulation-ready", () => {
    expect(SATELLITES).toHaveLength(5);
    for (const satellite of SATELLITES) {
      expect(satellite.sourceStatus).toBe("verified-public-metadata");
      expect(satellite.sources.length).toBeGreaterThan(0);
      expect(satellite.sources.every((source) => source.url.startsWith("https://"))).toBe(true);
      expect(satellite.defaultSeed).toBe(Number(satellite.noradId));
    }
  });
});
