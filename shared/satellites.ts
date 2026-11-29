export type SatelliteCategory = "Human spaceflight" | "Earth observation" | "Radar Earth observation" | "Space science";

export interface SatelliteSource {
  label: string;
  url: string;
}

export interface SatelliteRecord {
  slug: string;
  name: string;
  noradId: string;
  internationalDesignator: string;
  category: SatelliteCategory;
  operator: string;
  country: string;
  missionDescription: string;
  launchDate: string;
  manufacturer: string;
  orbitClass: string;
  altitudeKm: string;
  inclinationDeg: string;
  sourceStatus: "verified-public-metadata";
  lastUpdated: string;
  sources: SatelliteSource[];
  defaultScenario: "normal" | "rf-interference" | "signal-degradation" | "unexpected-telemetry" | "sensor-malfunction" | "multiple";
  defaultSeed: number;
  visualProfile: "station" | "earth-observer" | "radar-observer";
}

export const SATELLITE_CATEGORIES: SatelliteCategory[] = ["Human spaceflight", "Earth observation", "Radar Earth observation", "Space science"];

export const SATELLITES: SatelliteRecord[] = [
  {
    slug: "international-space-station",
    name: "International Space Station",
    noradId: "25544",
    internationalDesignator: "1998-067A",
    category: "Human spaceflight",
    operator: "NASA / Roscosmos / ESA / JAXA / CSA",
    country: "International partnership",
    missionDescription: "A permanently crewed orbital laboratory supporting research in human physiology, biology, materials science, engineering and technology.",
    launchDate: "1998-11-20",
    manufacturer: "International partnership; assembled on orbit",
    orbitClass: "Low Earth orbit",
    altitudeKm: "370–460",
    inclinationDeg: "51.6°",
    sourceStatus: "verified-public-metadata",
    lastUpdated: "2026-11-23",
    sources: [
      { label: "NASA — International Space Station", url: "https://www.nasa.gov/reference/international-space-station/" },
      { label: "N2YO — ISS catalog identity", url: "https://www.n2yo.com/satellite/?s=25544" },
    ],
    defaultScenario: "sensor-malfunction",
    defaultSeed: 25544,
    visualProfile: "station",
  },
  {
    slug: "landsat-8",
    name: "Landsat 8",
    noradId: "39084",
    internationalDesignator: "2013-008A",
    category: "Earth observation",
    operator: "USGS with NASA",
    country: "United States",
    missionDescription: "An Earth-observation mission using the Operational Land Imager and Thermal Infrared Sensor to maintain a long-term record of land cover, water and environmental change.",
    launchDate: "2013-02-11",
    manufacturer: "Orbital Sciences Corporation",
    orbitClass: "Near-polar, sun-synchronous LEO",
    altitudeKm: "705",
    inclinationDeg: "98.2°",
    sourceStatus: "verified-public-metadata",
    lastUpdated: "2026-11-23",
    sources: [
      { label: "NASA — Landsat 8 mission", url: "https://science.nasa.gov/mission/landsat-8/" },
      { label: "EO Handbook — Landsat 8 catalog identity", url: "https://database.eohandbook.com/database/missionsummary.aspx?missionID=547" },
    ],
    defaultScenario: "signal-degradation",
    defaultSeed: 39084,
    visualProfile: "earth-observer",
  },
  {
    slug: "sentinel-1a",
    name: "Sentinel-1A",
    noradId: "39634",
    internationalDesignator: "2014-016A",
    category: "Radar Earth observation",
    operator: "European Commission / ESA",
    country: "European Union",
    missionDescription: "A C-band synthetic-aperture radar observatory supporting all-weather, day-and-night imaging for land, ocean, ice, maritime surveillance and emergency response.",
    launchDate: "2014-04-03",
    manufacturer: "Thales Alenia Space Italy-led consortium",
    orbitClass: "Near-polar, sun-synchronous LEO",
    altitudeKm: "693",
    inclinationDeg: "98.18°",
    sourceStatus: "verified-public-metadata",
    lastUpdated: "2026-11-23",
    sources: [
      { label: "Copernicus SentiWiki — Sentinel-1 mission", url: "https://sentiwiki.copernicus.eu/web/s1-mission" },
      { label: "Satcat — Sentinel-1A catalog identity", url: "https://www.satcat.com/sats/39634" },
    ],
    defaultScenario: "rf-interference",
    defaultSeed: 39634,
    visualProfile: "radar-observer",
  },
  {
    slug: "hubble-space-telescope",
    name: "Hubble Space Telescope",
    noradId: "20580",
    internationalDesignator: "1990-037B",
    category: "Space science",
    operator: "NASA / ESA / STScI",
    country: "United States / Europe",
    missionDescription: "A space-based observatory studying the universe from ultraviolet through near-infrared wavelengths above Earth's atmosphere.",
    launchDate: "1990-04-24",
    manufacturer: "NASA / Lockheed Martin / PerkinElmer",
    orbitClass: "Low Earth orbit",
    altitudeKm: "483",
    inclinationDeg: "28.5°",
    sourceStatus: "verified-public-metadata",
    lastUpdated: "2026-11-24",
    sources: [
      { label: "NASA — About Hubble", url: "https://science.nasa.gov/mission/hubble/overview/about-hubble/" },
      { label: "N2YO — HST catalog identity", url: "https://www.n2yo.com/satellite/?s=20580" },
    ],
    defaultScenario: "unexpected-telemetry",
    defaultSeed: 20580,
    visualProfile: "earth-observer",
  },
  {
    slug: "terra-eos-am-1",
    name: "Terra (EOS AM-1)",
    noradId: "25994",
    internationalDesignator: "1999-068A",
    category: "Earth observation",
    operator: "NASA",
    country: "United States",
    missionDescription: "A multi-instrument Earth-observing platform measuring the atmosphere, land surface, oceans and climate system from a sun-synchronous orbit.",
    launchDate: "1999-12-18",
    manufacturer: "NASA / international instrument teams",
    orbitClass: "Near-polar, sun-synchronous LEO",
    altitudeKm: "705",
    inclinationDeg: "98.5°",
    sourceStatus: "verified-public-metadata",
    lastUpdated: "2026-11-24",
    sources: [
      { label: "NASA Terra — About the mission", url: "https://terra.nasa.gov/about" },
      { label: "N2YO — Terra catalog identity", url: "https://www.n2yo.com/satellite/?s=25994" },
    ],
    defaultScenario: "sensor-malfunction",
    defaultSeed: 25994,
    visualProfile: "earth-observer",
  },
];

export function getSatellite(slug: string | undefined) {
  return SATELLITES.find((satellite) => satellite.slug === slug);
}

export function searchSatellites(query: string) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return SATELLITES;
  return SATELLITES.filter((satellite) => [satellite.name, satellite.noradId, satellite.category, satellite.operator, satellite.country, satellite.missionDescription].some((field) => field.toLowerCase().includes(normalized)));
}

export function filterSatellites(options: { query?: string; category?: string; operator?: string }) {
  const query = (options.query ?? "").trim().toLowerCase();
  const category = (options.category ?? "all").toLowerCase();
  const operator = (options.operator ?? "all").toLowerCase();
  return SATELLITES.filter((satellite) => {
    const matchesQuery = !query || [satellite.name, satellite.noradId, satellite.category, satellite.operator, satellite.country, satellite.missionDescription].some((field) => field.toLowerCase().includes(query));
    const matchesCategory = category === "all" || satellite.category.toLowerCase() === category;
    const matchesOperator = operator === "all" || satellite.operator.toLowerCase().includes(operator);
    return matchesQuery && matchesCategory && matchesOperator;
  });
}
