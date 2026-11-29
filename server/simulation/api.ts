import type { Express, Request, Response } from "express";
import { clientState, compareSimulations, reportFor, SCENARIOS, type InvestigationStatus, type ScenarioId, type SimulationInput, readHistory } from "../../../shared/simulation";
import { filterSatellites, getSatellite } from "../../shared/satellites";
import { controlSimulation, getState, rawState, replaySimulation, reviewSimulation, startSimulation } from "./store";
import { compareHistoryRuns, getHistoryRun, listHistory } from "./history";
import { invokeLLM } from "../_core/llm";
import { orbitalDataService } from "../orbital/service";
import { registerOrbitalV2Routes } from "../orbital/v2Router";

function isScenario(value: unknown): value is ScenarioId {
  return typeof value === "string" && SCENARIOS.some((scenario) => scenario.id === value);
}

function jsonDownload(res: Response, filename: string, payload: unknown) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename=\"${filename}\"`);
  res.send(JSON.stringify(payload, null, 2));
}

function pdfEscape(text: string) {
  const normalized = text
    .replace(/[–—−]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/→/g, "->")
    .replace(/×/g, "x")
    .replace(/[^\x20-\x7E]/g, "?");
  return normalized.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function pdfFromLines(lines: string[]) {
  const linesPerPage = 48;
  const pages: string[][] = [];
  for (let index = 0; index < lines.length; index += linesPerPage) {
    pages.push(lines.slice(index, index + linesPerPage));
  }
  if (pages.length === 0) pages.push([]);

  const pageObjectIds = pages.map((_, index) => 4 + index * 2);
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>",
  ];

  for (const page of pages) {
    const commands = ["BT", "/F1 9 Tf", "50 755 Td"];
    page.forEach((line, index) => {
      if (index > 0) commands.push("0 -14 Td");
      commands.push(`(${pdfEscape(line.slice(0, 150))}) Tj`);
    });
    commands.push("ET");
    const stream = commands.join("\n");
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents " + (objects.length + 2) + " 0 R >>");
    objects.push(`<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`);
  }

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets[index + 1] = Buffer.byteLength(pdf, "ascii");
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "ascii");
}

function reportPdf(report: ReturnType<typeof reportFor>) {
  const lines = [
    "ORBITAL SENTINEL / INVESTIGATION REPORT",
    `Run ID: ${report.runId}`,
    `Satellite: ${report.satelliteId ?? "Unassociated simulation"}`,
    `Scenario: ${report.scenarioDescription}`,
    `Seed: ${report.seed}`,
    `Review status: ${report.operatorReviewStatus}`,
    "",
    "ANOMALY EVENTS",
    ...report.anomalyEvents.map((event) => `${event.timestamp} | ${event.signalMetric} | ${event.observedValue} vs ${event.baselineValue} | ${event.deviationScore.toFixed(2)} sigma | ${event.severity}`),
    "",
    "EVIDENCE",
    ...report.evidence.map((item) => `${item.agentId.toUpperCase()} | ${item.observation} | reliability ${Math.round(item.reliability * 100)}%`),
    "",
    "BAYESIAN HYPOTHESES",
    ...report.hypotheses.map((hypothesis) => `${hypothesis.label} | prior ${Math.round(hypothesis.priorProbability * 100)}% | likelihood ${Math.round(hypothesis.evidenceLikelihood * 100)}% | posterior ${Math.round(hypothesis.posteriorProbability * 100)}%`),
    "",
    "TIMELINE",
    ...report.timeline.map((item) => `${item.timestamp} | ${item.label} | ${item.status}`),
  ];
  return pdfFromLines(lines);
}

function deterministicAdvisor(state: ReturnType<typeof clientState>, reason?: string) {
  return {
    analysisOrigin: "deterministic" as const,
    commanderBrief: "Deterministic fallback is active. The Mission Commander is using the four structured specialist findings and the existing Bayesian engine without external language-model interpretation.",
    hypothesisExplanations: Object.fromEntries(state.hypotheses.map((hypothesis) => [hypothesis.hypothesisId, hypothesis.explanation])),
    reason,
  };
}

async function missionCommanderAdvisor() {
  const state = clientState(rawState());
  try {
    const result = await invokeLLM({
      model: "gpt-5-mini",
      maxCompletionTokens: 3000,
      reasoning: { effort: "low" },
      responseFormat: { type: "json_object" },
      messages: [
        { role: "system", content: "You are an aerospace investigation writing assistant. Rewrite only the supplied synthetic findings. Never invent telemetry, threats, incidents, spacecraft status, evidence IDs, measurements, or probabilities. Preserve uncertainty. Return JSON only." },
        { role: "user", content: JSON.stringify({ runId: state.runId, scope: "Synthetic simulation only; no live spacecraft data.", findings: state.specialistFindings, hypotheses: state.hypotheses, task: "Write a concise commanderBrief and hypothesisExplanations keyed only by supplied hypothesis IDs. Keep all probabilities and evidence links unchanged." }) },
      ],
    });
    const content = result.choices[0]?.message.content;
    const parsed = typeof content === "string" ? JSON.parse(content) as { commanderBrief?: unknown; hypothesisExplanations?: unknown } : null;
    if (!parsed || typeof parsed.commanderBrief !== "string" || !parsed.hypothesisExplanations || typeof parsed.hypothesisExplanations !== "object") return deterministicAdvisor(state);
    const allowed = new Set(state.hypotheses.map((hypothesis) => hypothesis.hypothesisId));
    const explanations = Object.fromEntries(Object.entries(parsed.hypothesisExplanations as Record<string, unknown>).filter(([id, value]) => allowed.has(id) && typeof value === "string").map(([id, value]) => [id, (value as string).slice(0, 800)]));
    return { analysisOrigin: "llm" as const, commanderBrief: parsed.commanderBrief.slice(0, 1000), hypothesisExplanations: explanations };
  } catch (error) {
    return deterministicAdvisor(state, error instanceof Error ? error.message : "LLM advisor unavailable");
  }
}

export function registerSimulationRoutes(app: Express) {
  registerOrbitalV2Routes(app);
  app.get("/api/simulation/scenarios", (_req, res) => res.json({ scenarios: SCENARIOS }));
  app.get("/api/orbital-data/:noradId", async (req, res) => {
    const noradId = req.params.noradId;
    if (!/^\d{1,9}$/.test(noradId)) return res.status(400).json({ error: "Invalid NORAD catalog ID" });
    const orbital = await orbitalDataService.get(noradId);
    return res.status(orbital.status === "unavailable" ? 503 : 200).json(orbital);
  });
  app.get("/api/satellites/:slug/orbital-data", async (req, res) => {
    const satellite = getSatellite(req.params.slug);
    if (!satellite) return res.status(404).json({ error: "Satellite profile not found" });
    const orbital = await orbitalDataService.get(satellite.noradId);
    return res.status(orbital.status === "unavailable" ? 503 : 200).json(orbital);
  });
  app.get("/api/satellites", (req, res) => res.json({ satellites: filterSatellites({ query: typeof req.query.search === "string" ? req.query.search : "", category: typeof req.query.category === "string" ? req.query.category : "all", operator: typeof req.query.operator === "string" ? req.query.operator : "all" }) }));
  app.get("/api/satellites/:slug", (req, res) => {
    const satellite = getSatellite(req.params.slug);
    if (!satellite) return res.status(404).json({ error: "Satellite profile not found" });
    return res.json({ satellite });
  });
  app.get("/api/satellites/:slug/passport", (req, res) => {
    const satellite = getSatellite(req.params.slug);
    if (!satellite) return res.status(404).json({ error: "Satellite profile not found" });
    const state = rawState();
    const simulation = state.satelliteId === satellite.slug ? reportFor(state) : null;
    const passport = { satellite, simulation, generatedAt: new Date().toISOString(), scope: "Public metadata plus deterministic synthetic telemetry; not a spacecraft health record.", dataLimitations: ["Catalogue specifications are curated from linked public sources and are not fetched live.", "Telemetry, anomalies, evidence, and Bayesian rankings are deterministic simulation outputs.", "No live tracking, operational health monitoring, cyberattack detection, or spacecraft protection is claimed."], investigationHistory: simulation ? [{ runId: simulation.runId, scenario: simulation.scenario, generatedAt: simulation.generatedAt, operatorReviewStatus: simulation.operatorReviewStatus }] : [] };
    if (req.query.format === "pdf") {
      const lines = [`ORBITAL SENTINEL / MISSION PASSPORT`, `Satellite: ${satellite.name}`, `NORAD ID: ${satellite.noradId}`, `International designator: ${satellite.internationalDesignator}`, `Operator: ${satellite.operator}`, `Mission: ${satellite.missionDescription}`, `Orbit: ${satellite.orbitClass} / ${satellite.altitudeKm} km / ${satellite.inclinationDeg}`, `Sources: ${satellite.sources.map((source) => source.url).join(" | ")}`, "", "INVESTIGATION SNAPSHOT", ...(simulation ? [`Run: ${simulation.runId}`, `Scenario: ${simulation.scenarioDescription}`, `Anomaly events: ${simulation.anomalyEvents.length}`, `Evidence records: ${simulation.evidence.length}`, `Review status: ${simulation.operatorReviewStatus}`, `Leading hypothesis: ${simulation.hypotheses[0]?.label ?? "None"}`] : ["No associated investigation run yet."]), "", "DATA LIMITATIONS", ...passport.dataLimitations.map((item) => `- ${item}`)];
      const text = pdfFromLines(lines);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${satellite.slug}-mission-passport.pdf"`);
      return res.send(text);
    }
    return jsonDownload(res, `${satellite.slug}-mission-passport.json`, passport);
  });
  app.get("/api/simulation/state", (_req, res) => res.json(getState()));
  app.get("/api/simulation/history", async (req, res) => {
    const history = readHistory();
    res.json(history);
  });
  app.get("/api/simulation/history/:runId", async (req, res) => {
    const { runId } = req.params;
    const entry = getHistoryRun(runId);
    if (!entry) return res.status(404).json({ error: "History entry not found" });
    res.json(entry);
  });

  app.post("/api/simulation/start", (req: Request, res: Response) => {
    const body = req.body ?? {};
    const state = startSimulation({
      satelliteId: typeof body.satelliteId === "string" && getSatellite(body.satelliteId) ? body.satelliteId : undefined,
      scenario: isScenario(body.scenario) ? body.scenario : "rf-interference",
      seed: typeof body.seed === "number" ? body.seed : undefined,
      injectionTime: typeof body.injectionTime === "number" ? body.injectionTime : undefined,
      detectionThreshold: typeof body.detectionThreshold === "number" ? body.detectionThreshold : undefined,
      speed: typeof body.speed === "number" ? body.speed : undefined,
    });
    res.status(201).json(state);
  });
  app.post("/api/mission-commander/analyze", async (_req, res) => {
    res.json(await missionCommanderAdvisor());
  });
  app.post("/api/simulation/control", (req: Request, res: Response) => {
    const action = req.body?.action;
    if (!["pause", "resume", "reset"].includes(action)) return res.status(400).json({ error: "Unsupported simulation action" });
    res.json(controlSimulation(action, { speed: req.body?.speed }));
  });
  app.post("/api/simulation/replay", (_req, res) => res.status(201).json(replaySimulation()));
  app.post("/api/simulation/compare", (req: Request, res: Response) => {
    const normalize = (value: unknown): SimulationInput => {
      const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
      return { scenario: isScenario(input.scenario) ? input.scenario : "rf-interference", seed: typeof input.seed === "number" ? input.seed : 240117, injectionTime: typeof input.injectionTime === "number" ? input.injectionTime : 18, detectionThreshold: typeof input.detectionThreshold === "number" ? input.detectionThreshold : 3, speed: typeof input.speed === "number" ? input.speed : 1 };
    };
    res.json(compareSimulations(normalize(req.body?.left), normalize(req.body?.right)));
  });
  app.post("/api/simulation/review", (req: Request, res: Response) => {
    const status = req.body?.status;
    if (!["DETECTED", "CORRELATING", "REVIEWED"].includes(status)) return res.status(400).json({ error: "Unsupported investigation status" });
    res.json(reviewSimulation(status as InvestigationStatus, typeof req.body?.decision === "string" ? req.body.decision : null));
  });
  app.get("/api/simulation/report", (req: Request, res: Response) => {
    const report = reportFor(rawState());
    if (req.query.format === "pdf") {
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename=\"${report.runId}-investigation-report.pdf\"`);
      return res.send(reportPdf(report));
    }
    return jsonDownload(res, `${report.runId}-investigation-report.json`, report);
  });

  // ── Durable Incident History (new endpoints; existing endpoints above are unchanged) ──

  app.get("/api/simulation/history", (req: Request, res: Response) => {
    const rawLimit = Number(req.query.limit ?? 20);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(Math.floor(rawLimit), 50)) : 20;
    return res.json({ runs: listHistory(limit) });
  });

  app.get("/api/simulation/history/:runId", (req: Request, res: Response) => {
    const runId = req.params.runId.trim();
    if (!runId) return res.status(400).json({ error: "runId is required" });
    const run = getHistoryRun(runId);
    if (!run) return res.status(404).json({ error: `Run ${runId} not found in incident history` });
    return res.json(run);
  });

  app.post("/api/simulation/history/compare", (req: Request, res: Response) => {
    const { leftRunId, rightRunId } = (req.body ?? {}) as { leftRunId?: unknown; rightRunId?: unknown };
    if (typeof leftRunId !== "string" || typeof rightRunId !== "string") {
      return res.status(400).json({ error: "Both leftRunId and rightRunId (strings) are required" });
    }
    const result = compareHistoryRuns(leftRunId.trim(), rightRunId.trim());
    if (!result) return res.status(404).json({ error: "One or both run IDs were not found in incident history" });
    return res.json(result);
  });
}
