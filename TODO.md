# Orbital Sentinel — delivery outcomes

## Implement a premium simulation-first operator interface
- Build a responsive one-page website for ORBITAL SENTINEL with a dark space-operations visual system and distinctive branding.
- Present the core message: one satellite, multiple warning signs, one explainable investigation.
- Keep all generated data and telemetry clearly labelled as simulated.

## Create the scroll-driven incident storyline
- Move the narrative from simulated baseline to injected anomaly, detection, evidence correlation, ranked hypotheses, outcome, and honesty about scope.
- Add smooth reveal and scroll-progress motion without making the interface difficult to read or operate.
- Keep navigation usable on desktop and mobile with anchored section links.

## Build the operator evidence view
- Show satellite/simulation status, a current telemetry indicator, anomaly timestamp, collected evidence, ranked hypotheses, and the investigation state: detected, correlating, reviewed.
- Include a live-looking Signal Agent module with anomaly score and expected-baseline comparison.
- Include a Bayesian correlation view with competing hypotheses, confidence-style scores, and plain-language rationale.

## Add replay and scope transparency
- Provide a deterministic replay/reset interaction for the synthetic incident.
- Distinguish implemented capabilities (Digital Twin, Signal Agent, Evidence Correlation Engine, Cyber/Health/Orbit evidence agents) from proposed extensions (real-time telemetry).
- State the prototype limitation honestly: it demonstrates a simulation-first workflow and does not claim operational satellite protection.

## Add the cinematic satellite introduction to the existing website
- Use the exact supplied MP4 as the opening experience rather than creating a separate website or duplicating the dashboard.
- Pin the video section while the user scrolls and set `video.currentTime` from scroll progress for genuine scroll-controlled playback.
- Use the actual video beats for the Earth/satellite reveal, anomaly moment, agent overlays, multi-agent investigation label, evidence-correlation handoff, and “DETECT. CORRELATE. INVESTIGATE.” tagline.
- Seamlessly hand the user from the final video state into the existing Orbital Sentinel dashboard, with desktop, tablet/mobile, preload, and reduced-motion support.

## Integrate the deterministic multi-agent simulation backend
- Implemented: file-backed simulation runs with unique Run IDs, deterministic seeds, configurable scenario, injection time, detection threshold, speed, pause/resume/reset, and replay.
- Implemented: REST endpoints under `/api/simulation` for scenarios, state, start, controls, replay, review transitions, and JSON/PDF report export.
- Implemented: generated telemetry for RF, SNR, frequency deviation, packet loss, latency, temperature, power, orbital position, and orbital velocity; live dashboard values now read from the API state.
- Implemented: Signal, Cyber, Health, and Orbit evidence records with metric observations, expected values, reliability, and explanations derived from simulation data.
- Implemented: transparent Bayesian hypothesis updates with priors, likelihoods, normalized posterior probabilities, supporting/contradicting evidence IDs, and plain-language explanations.
- Implemented: investigation timeline and operator status controls for `DETECTED → CORRELATING → REVIEWED`, with persisted review decision state.
- Implemented: JSON and PDF investigation report downloads connected to the active simulation run.
- Implemented: automated Vitest coverage for deterministic telemetry, anomaly thresholds, evidence consistency, Bayesian normalization, replay identity, status projection, and run comparison.
- Partial: persistence is file-backed JSON for this prototype; it is not yet a managed database or multi-user operational service.
- Planned: real satellite connectivity, production authentication/authorization, autonomous AI model calls, and operational alerting remain explicitly out of scope.

## Add the elite mission-control upgrade without replacing the application
- Implemented: interactive evidence constellation with clickable Signal, Cyber, Health, and Orbit nodes backed by active API evidence records.
- Implemented: evidence detail inspection showing observed value, expected baseline, reliability, explanation, and linked hypothesis IDs.
- Implemented: deterministic what-if comparison endpoint and UI that generates two completed runs from explicit scenario, seed, injection-time, and threshold inputs without mutating the active run.
- Implemented: comparison output showing both Run IDs, anomaly counts, evidence counts, leading hypotheses, event deltas, and whether the leading hypothesis changed.
- Implemented: responsive mobile layout for the constellation and comparison panels; the cinematic intro remains intact and the existing navigation/API contracts are preserved.
- Implemented: the digital twin is now a performant native Three.js 3D scene with camera controls, atmospheric Earth rendering, clouds, spacecraft-specific models, and illustrative orbital animation.
- Planned: a dedicated full-screen command-centre route, richer satellite selection/zoom, timeline stage-by-stage evidence playback, and multi-run persistence can be added without changing the current simulation contracts.

## Add the satellite intelligence explorer and mission passport layer
- Implemented: dedicated `/explorer` and `/explorer/:slug` routes with a searchable curated catalogue covering satellite name, NORAD ID, mission category, country/operator, and mission description.
- Implemented: source-labelled identity profiles for the International Space Station, Landsat 8, and Sentinel-1A, including international designator, launch date, manufacturer, orbit classification, representative altitude, inclination, verified public source links, and last-updated date.
- Implemented: interactive representative digital twin with Earth, orbital paths, solar-panel spacecraft model, satellite selection, drag rotation, zoom controls, and an explicit “not the physical spacecraft” boundary.
- Implemented: profile-level `RUN INVESTIGATION` action connected to the existing deterministic simulation engine through an optional `satelliteId`; generated telemetry, four-domain evidence, Bayesian ranking, operator review, replay, and reports remain the same pipeline.
- Implemented: mission passport JSON/PDF exports combining curated public metadata with an optional associated synthetic investigation snapshot.
- Implemented: explicit UI/API language distinguishes verified public metadata, synthetic telemetry, deterministic evidence generation, Bayesian model output, and future real-time connectivity.
- Partial: the catalogue is intentionally curated and static for the prototype; it does not provide live orbital tracking, real-time spacecraft status, or operational health monitoring.
- Planned: a production deployment can replace the curated records with authenticated public catalog feeds and managed historical investigation storage without changing the profile or simulation contracts.

## Continue the ultimate hackathon upgrade
- Implemented: expanded the curated source-labelled catalogue with Hubble Space Telescope and Terra (EOS AM-1), using NASA and public catalog identity references for metadata fields.
- Implemented: Satellite Explorer filters for mission type and operator, alongside existing name, NORAD ID, country, and mission-description search.
- Implemented: two-satellite public specification comparison with responsive desktop and mobile layouts and direct profile links.
- Implemented: profile-level scenario selection so RUN INVESTIGATION uses an explicit configurable scenario while preserving deterministic seed and existing simulation contracts.
- Implemented: visible investigation-start error handling on satellite profiles.
- Implemented: mission passport JSON limitation metadata, investigation history, and richer PDF investigation snapshot fields.
- Implemented: the digital twin is a premium native Three.js 3D scene with responsive camera controls, satellite-specific spacecraft geometry, atmospheric effects, and clearly labelled illustrative orbital movement; orbital positions remain simulated.
- Planned: full-screen Command Centre routing, stage-by-stage replay playback, historical multi-run persistence, and authenticated live catalog/telemetry connectors remain future extensions.

## Add the AI Mission Commander without replacing the simulation engine
- Implemented: central Mission Commander interface opened from the existing Command Centre, preserving the Three.js Digital Twin, Explorer routes, APIs, simulation logic, Bayesian engine, and investigation workflows.
- Implemented: four-domain Signal, Cyber, Health, and Orbit finding cards with evidence IDs, observed/expected values, reliability, and provenance language.
- Implemented: investigation summary, confidence levels, competing hypothesis explanations, support/contradiction counts, recommended operator steps, and the complete telemetry-to-review reasoning trail.
- Implemented: loading, error, empty, pending-evidence, and action-error states, plus Run Investigation and operator review-state controls.
- Implemented: focused automated coverage for Mission Commander view-model derivation, four-agent collection, Bayesian ranking, recommendations, reasoning trail, empty state, and non-live integrity wording.
- Implemented: structured Signal, Cyber, Health, and Orbit findings with domain assessments, quality scores, confidence scores, supporting/contradicting evidence IDs, analysis method, and source-record provenance.
- Implemented: Mission Commander Bayesian explanations now include an explicit four-specialist synthesis while preserving deterministic measurements, evidence links, priors, likelihoods, and posterior probabilities.
- Implemented: optional server-side built-in LLM advisor uses the verified project model catalog, receives only bounded synthetic findings, and returns a validated commander brief; provider failures, invalid JSON, truncation, or missing credentials cleanly fall back to deterministic analysis.
- Implemented: UI labels deterministic, LLM-assisted, synthetic, and non-live boundaries separately; no telemetry, threats, or real satellite incidents are fabricated.
- Explicit boundary: LLM wording is advisory only. Deterministic telemetry, specialist evidence, and Bayesian probabilities remain authoritative for this simulation-first prototype.


## Integrate public orbital elements without replacing synthetic investigation workflows
- Retrieve actual public OMM orbital elements for every supported NORAD ID from CelesTrak server-side using the documented `CATNR` JSON endpoint; validate the returned NORAD ID and epoch before use.
- Propagate verified public elements with `satellite.js` and expose the result as an illustrative SGP4/SDP4-derived position, never as live spacecraft telemetry or operational health.
- Expose source/provider, NORAD ID, element epoch, retrieval timestamp, freshness, raw OMM identifiers, and propagation metadata through an orbital-data API while keeping deterministic simulation telemetry and Bayesian state separate.
- Provide explicit loading, available, stale, error, and unavailable states, including stale-on-provider-error fallback only when a previously valid cache entry exists.
- Connect verified propagated positions to the existing Three.js Digital Twin while retaining the deterministic illustrative fallback and labelling both motion models accurately.
- Preserve the specialist agents, Mission Commander, Bayesian engine, simulation routes, satellite profiles, search/filter behavior, and existing page routes.
- Add automated coverage for OMM validation, propagation sanity, cache TTL, stale fallback, provider failures, unavailable responses, and client orbital-state presentation.
- Validate with TypeScript, automated tests, production build, API checks, browser checks, and `git diff --check`; do not deploy without explicit authorization.
