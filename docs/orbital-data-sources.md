# Orbital data integration sources

- CelesTrak GP data documentation: https://celestrak.org/NORAD/documentation/gp-data-formats.php
  - GP queries use `https://celestrak.org/NORAD/elements/gp.php?{QUERY}=VALUE&FORMAT=VALUE`.
  - `CATNR` retrieves one catalog number; query names are uppercase.
  - `FORMAT=JSON` returns OMM keywords, including `OBJECT_NAME`, `EPOCH`, `NORAD_CAT_ID`, `MEAN_MOTION`, `ECCENTRICITY`, `INCLINATION`, `RA_OF_ASC_NODE`, `ARG_OF_PERICENTER`, `MEAN_ANOMALY`, `BSTAR`, `MEAN_MOTION_DOT`, and `MEAN_MOTION_DDOT` when available.
  - CelesTrak recommends OMM formats for newer catalog numbers; TLE is limited to five-digit catalog numbers.
- CelesTrak current elements page: https://celestrak.org/NORAD/elements/
  - The public current-data page exposes JSON, JSON pretty-print, XML, KVN, TLE/3LE, and 2LE links.
  - The page states the catalog now includes six-digit catalog numbers, so the integration uses JSON OMM rather than assuming TLE is always available.
- satellite.js repository: https://github.com/shashwatak/satellite-js
  - MIT-licensed JavaScript library supporting SGP4/SDP4 propagation from TLE or OMM.
  - `json2satrec(omm)` creates a record; `propagate(satrec, date)` returns ECI position/velocity or null on failure.
  - `eciToGeodetic(positionEci, gstime(date))` converts propagated ECI coordinates to geodetic latitude/longitude/height.

Implementation boundary: CelesTrak elements and propagated positions are public orbital data, not spacecraft telemetry or operational health. The UI must show source, epoch, retrieval time, freshness, propagation status, and stale/unavailable states separately from synthetic simulation data.
