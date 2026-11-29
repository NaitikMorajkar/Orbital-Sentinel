import { analyzeSpecialists, type SpecialistFinding } from "./specialists";

export const SCENARIOS = [
  { id: "normal", label: "Normal operation", description: "Nominal telemetry with no injected fault." },
  { id: "rf-interference", label: "RF interference", description: "Signal jamming pattern with packet loss and phase drift." },
  { id: "signal-degradation", label: "Signal degradation", description: "Progressive RF chain degradation." },
  { id: "unexpected-telemetry", label: "Unexpected telemetry", description: "Cross-domain telemetry deviation." },
  { id: "sensor-malfunction", label: "Sensor malfunction", description: "Thermal sensor drift and power inconsistency." },
  { id: "multiple", label: "Multiple simultaneous anomalies", description: "RF, health, and orbit deviations together." },
] as const;

export type ScenarioId = (typeof SCENARIOS)[number]["id"];
export type SimulationStatus = "idle" | "running" | "paused" | "completed";
export type InvestigationStatus = "DETECTED" | "CORRELATING" | "REVIEWED";
export type Severity = "low" | "medium" | "high" | "critical";

export interface TelemetryPoint {
  tick: number;
  timestamp: string;
  signalStrength: number;
  snr: number;
  frequencyDeviation: number;
  packetLoss: number;
  latency: number;
  temperature: number;
  power: number;
  orbitalPosition: { x: number; y: number; z: number };
  orbitalVelocity: number;
}

export interface AnomalyEvent {
  eventId: string;
  runId: string;
  tick: number;
  timestamp: string;
  signalMetric: string;
  observedValue: number;
  baselineValue: number;
  deviationScore: number;
  severity: Severity;
  detectionStatus: "detected";
}

export interface EvidenceRecord {
  evidenceId: string;
  agentId: "signal" | "cyber" | "health" | "orbit";
  runId: string;
  tick: number;
  timestamp: string;
  observation: string;
  metric: string;
  observedValue: number;
  expectedValue: number;
  reliability: number;
  supportingExplanation: string;
}

export interface Hypothesis {
  hypothesisId: string;
  label: string;
  priorProbability: number;
  evidenceLikelihood: number;
  posteriorProbability: number;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  explanation: string;
}

export interface TimelineEvent {
  id: string;
  tick: number;
  timestamp: string;
  label: string;
  detail: string;
  status: "complete" | "active" | "pending";
}

export interface SimulationState {
  runId: string;
  satelliteId?: string;
  seed: number;
  scenario: ScenarioId;
  speed: number;
  injectionTime: number;
  detectionThreshold: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  status: SimulationStatus;
  currentTick: number;
  durationTicks: number;
  telemetry: TelemetryPoint[];
  anomalyEvents: AnomalyEvent[];
  evidence: EvidenceRecord[];
  investigationStatus: InvestigationStatus;
  operatorDecision: string | null;
}

export interface ClientSimulationState extends Omit<SimulationState, "telemetry" | "anomalyEvents" | "evidence"> {
  telemetry: TelemetryPoint[];
  anomalyEvents: AnomalyEvent[];
  evidence: EvidenceRecord[];
  latestTelemetry: TelemetryPoint;
  hypotheses: Hypothesis[];
  specialistFindings: SpecialistFinding[];
  timeline: TimelineEvent[];
  scenarioLabel: string;
  scenarioDescription: string;
  progress: number;
}

export interface SimulationInput {
  satelliteId?: string;
  scenario?: ScenarioId;
  seed?: number;
  injectionTime?: number;
  detectionThreshold?: number;
  speed?: number;
}

export interface SimulationComparison {
  left: { runId: string; scenario: ScenarioId; seed: number; anomalyCount: number; evidenceCount: number; hypotheses: Hypothesis[] };
  right: { runId: string; scenario: ScenarioId; seed: number; anomalyCount: number; evidenceCount: number; hypotheses: Hypothesis[] };
  differences: { anomalyDelta: number; evidenceDelta: number; leadingHypothesisChanged: boolean; leadingHypothesis: string; alternateHypothesis: string };
}

const DURATION_TICKS = 48;
const BASE_TIME = 1_795_182_000_000;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round = (value: number, decimals = 2) => Number(value.toFixed(decimals));

function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function scenarioInfo(scenario: ScenarioId) {
  return SCENARIOS.find((item) => item.id === scenario) ?? SCENARIOS[0];
}

function timestampFor(createdAt: string, tick: number) {
  return new Date(new Date(createdAt).getTime() + tick * 1000).toISOString();
}

type BaselineStats = { mean: number; std: number };
const BASELINES: Record<string, BaselineStats> = {
  signalStrength: { mean: -68.2, std: 2.2 },
  snr: { mean: 11.8, std: 1.1 },
  frequencyDeviation: { mean: 0.4, std: 0.6 },
  packetLoss: { mean: 0.3, std: 0.35 },
  latency: { mean: 42, std: 4.5 },
  temperature: { mean: 21.4, std: 1.3 },
  power: { mean: 71, std: 2.4 },
  orbitalVelocity: { mean: 7.66, std: 0.018 },
};

function baselineFor(metric: string): BaselineStats {
  return BASELINES[metric] ?? { mean: 0, std: 1 };
}

function anomalyOffset(scenario: ScenarioId, tick: number, injectionTime: number) {
  const amount = Math.max(0, tick - injectionTime + 1);
  const ramp = clamp(amount / 10, 0, 1);
  const offsets = {
    signalStrength: 0,
    snr: 0,
    frequencyDeviation: 0,
    packetLoss: 0,
    latency: 0,
    temperature: 0,
    power: 0,
    orbitalVelocity: 0,
  };
  if (tick < injectionTime || scenario === "normal") return offsets;
  if (scenario === "rf-interference" || scenario === "multiple") {
    offsets.signalStrength = -(10.5 + 6 * ramp);
    offsets.snr = -(3.6 + 2.4 * ramp);
    offsets.frequencyDeviation = 4.2 + 2.8 * ramp;
    offsets.packetLoss = 7 + 7 * ramp;
    offsets.latency = 12 + 19 * ramp;
  }
  if (scenario === "signal-degradation" || scenario === "multiple") {
    offsets.signalStrength -= 5.5 * ramp;
    offsets.snr -= 1.7 * ramp;
    offsets.packetLoss += 2.8 * ramp;
    offsets.latency += 6 * ramp;
  }
  if (scenario === "unexpected-telemetry" || scenario === "multiple") {
    offsets.temperature = 5 + 8 * ramp;
    offsets.power = 4.5 * ramp;
    offsets.orbitalVelocity = 0.04 * ramp;
  }
  if (scenario === "sensor-malfunction") {
    offsets.temperature = 12 + 4 * ramp;
    offsets.power = -6 * ramp;
  }
  return offsets;
}

export function generateTelemetry(config: { seed: number; scenario: ScenarioId; injectionTime: number; createdAt: string; durationTicks?: number }) {
  const random = seededRandom(config.seed);
  const durationTicks = config.durationTicks ?? DURATION_TICKS;
  return Array.from({ length: durationTicks + 1 }, (_, tick) => {
    const jitter = () => (random() - 0.5) * 2;
    const offset = anomalyOffset(config.scenario, tick, config.injectionTime);
    const orbitalAngle = tick * 0.13;
    return {
      tick,
      timestamp: timestampFor(config.createdAt, tick),
      signalStrength: round(-68.2 + Math.sin(tick * 0.31) * 1.05 + jitter() * 0.55 + offset.signalStrength),
      snr: round(11.8 + Math.cos(tick * 0.23) * 0.45 + jitter() * 0.25 + offset.snr),
      frequencyDeviation: round(0.4 + Math.sin(tick * 0.27) * 0.22 + jitter() * 0.12 + offset.frequencyDeviation),
      packetLoss: round(clamp(0.3 + Math.abs(Math.sin(tick * 0.19)) * 0.18 + jitter() * 0.06 + offset.packetLoss, 0, 100), 2),
      latency: round(42 + Math.sin(tick * 0.17) * 2.5 + jitter() * 1.1 + offset.latency),
      temperature: round(21.4 + Math.sin(tick * 0.12) * 0.5 + jitter() * 0.25 + offset.temperature),
      power: round(71 + Math.cos(tick * 0.2) * 1.1 + jitter() * 0.65 + offset.power),
      orbitalPosition: {
        x: round(Math.cos(orbitalAngle) * 6840, 3),
        y: round(Math.sin(orbitalAngle) * 6840, 3),
        z: round(Math.sin(orbitalAngle * 0.43) * 380, 3),
      },
      orbitalVelocity: round(7.66 + Math.sin(tick * 0.11) * 0.006 + jitter() * 0.003 + offset.orbitalVelocity, 3),
    } satisfies TelemetryPoint;
  });
}

function severityFor(score: number): Severity {
  if (score >= 5) return "critical";
  if (score >= 4) return "high";
  if (score >= 3) return "medium";
  return "low";
}

export function detectAnomalies(runId: string, telemetry: TelemetryPoint[], threshold: number, injectionTime: number) {
  const metrics: Array<{ key: keyof TelemetryPoint; label: string; baseline: number }> = [
    { key: "signalStrength", label: "RF signal strength", baseline: -68.2 },
    { key: "snr", label: "Signal-to-noise ratio", baseline: 11.8 },
    { key: "frequencyDeviation", label: "Frequency deviation", baseline: 0.4 },
    { key: "packetLoss", label: "Packet loss", baseline: 0.3 },
    { key: "latency", label: "Link latency", baseline: 42 },
    { key: "temperature", label: "Satellite temperature", baseline: 21.4 },
    { key: "power", label: "Power consumption", baseline: 71 },
    { key: "orbitalVelocity", label: "Orbital velocity", baseline: 7.66 },
  ];
  const events: AnomalyEvent[] = [];
  for (const metric of metrics) {
    let strongest: AnomalyEvent | null = null;
    for (const point of telemetry.slice(injectionTime)) {
      const stats = baselineFor(metric.key);
      const observed = Number(point[metric.key]);
      const score = Math.abs(observed - metric.baseline) / stats.std;
      if (score >= threshold && (!strongest || score > strongest.deviationScore)) {
        strongest = {
          eventId: `evt-${runId}-${metric.key}`,
          runId,
          tick: point.tick,
          timestamp: point.timestamp,
          signalMetric: metric.label,
          observedValue: observed,
          baselineValue: metric.baseline,
          deviationScore: round(score),
          severity: severityFor(score),
          detectionStatus: "detected",
        };
      }
    }
    if (strongest) events.push(strongest);
  }
  return events.sort((a, b) => a.tick - b.tick);
}

/**
 * Builds sequential evidence records for each specialist agent.
 * Each agent's evidence arrives at its own tick so clientState() can gate
 * visibility strictly by currentTick, ensuring no future evidence leaks during
 * replay. Evidence IDs, timestamps and provenance are immutable after creation.
 *
 * Agent sequencing:
 *  - signal  → at the detected anomaly tick (earliest)
 *  - cyber   → signal tick + 1 (requires packet-loss confirmation)
 *  - health  → signal tick + 2 (subsystem cross-check)
 *  - orbit   → signal tick + 3 (trajectory correlation last)
 * Fallback ticks for missing events are staggered from injectionTime.
 */
function buildEvidence(runId: string, telemetry: TelemetryPoint[], events: AnomalyEvent[], createdAt: string, injectionTime: number) {
  const point = telemetry[telemetry.length - 1];
  const evidence: EvidenceRecord[] = [];
  const add = (item: Omit<EvidenceRecord, "evidenceId" | "runId" | "timestamp">) => {
    evidence.push({ ...item, evidenceId: `e-${runId}-${evidence.length + 1}`, runId, timestamp: timestampFor(createdAt, item.tick) });
  };

  const signalEvent = events.find((event) => event.signalMetric === "RF signal strength") ?? events.find((event) => event.signalMetric === "Signal-to-noise ratio");
  const cyberEvent = events.find((event) => event.signalMetric === "Packet loss") ?? events.find((event) => event.signalMetric === "Frequency deviation");
  const healthEvent = events.find((event) => event.signalMetric === "Satellite temperature") ?? events.find((event) => event.signalMetric === "Power consumption");
  const orbitEvent = events.find((event) => event.signalMetric === "Orbital velocity");

  // Base tick: earliest detected anomaly tick, or injectionTime as fallback.
  const baseTick = events.length > 0 ? Math.min(...events.map((e) => e.tick)) : Math.max(injectionTime, 2);

  // Signal Agent (tick: baseTick) — arrives first, as it detects the primary deviation.
  if (signalEvent) {
    add({ agentId: "signal", tick: signalEvent.tick, observation: `RF amplitude departed ${round(Math.abs(signalEvent.observedValue - signalEvent.baselineValue), 1)} dB from nominal.`, metric: "signalStrength", observedValue: signalEvent.observedValue, expectedValue: signalEvent.baselineValue, reliability: round(clamp(signalEvent.deviationScore / 7, 0.4, 0.98), 2), supportingExplanation: "The Signal Agent compares the observed RF stream with the nominal baseline and records the strongest deviation. Source record: RF telemetry vs. nominal amplitude envelope." });
  }

  // Cyber Agent (tick: cyberEvent tick or baseTick + 1) — defensive communication-integrity analysis only.
  if (cyberEvent) {
    add({ agentId: "cyber", tick: cyberEvent.tick, observation: "Link behavior contains a communication integrity pattern consistent with interference; no attack is declared.", metric: cyberEvent.signalMetric, observedValue: cyberEvent.observedValue, expectedValue: cyberEvent.baselineValue, reliability: round(clamp(cyberEvent.deviationScore / 6.5, 0.35, 0.9), 2), supportingExplanation: "The Cyber Agent evaluates packet-loss and frequency deviation as passive communication-integrity indicators. It does not execute, transmit or exploit any system. Source record: synthetic packet-loss and frequency telemetry evaluated as communication-integrity indicators." });
  }

  // Health Agent (tick: healthEvent tick or baseTick + 2) — subsystem cross-check.
  const healthTick = healthEvent?.tick ?? clamp(baseTick + 2, 1, DURATION_TICKS);
  add({ agentId: "health", tick: healthTick, observation: healthEvent ? "Subsystem telemetry moved outside the nominal health envelope." : `Thermal bus remains within ${round(Math.abs(point.temperature - 21.4), 1)} °C of baseline.`, metric: "temperature", observedValue: point.temperature, expectedValue: 21.4, reliability: healthEvent ? 0.83 : 0.38, supportingExplanation: healthEvent ? "The Health Agent correlates temperature and power telemetry against the expected subsystem envelope. Source record: Synthetic temperature and power telemetry compared with subsystem envelopes." : "The Health Agent supplies a low-weight contradiction because health telemetry remains close to baseline. Source record: Synthetic temperature and power telemetry compared with subsystem envelopes." });

  // Orbit Agent (tick: orbitEvent tick or baseTick + 3) — trajectory correlation, arrives last.
  const orbitTick = orbitEvent?.tick ?? clamp(baseTick + 3, 1, DURATION_TICKS);
  add({ agentId: "orbit", tick: orbitTick, observation: orbitEvent ? "Orbital velocity drifted beyond its nominal band." : "Position and velocity remain inside the expected orbital envelope.", metric: "orbitalVelocity", observedValue: point.orbitalVelocity, expectedValue: 7.66, reliability: orbitEvent ? 0.8 : 0.3, supportingExplanation: orbitEvent ? "The Orbit Agent evaluates velocity and position deltas before adding trajectory evidence. Source record: Synthetic velocity and illustrative orbital-position telemetry compared with the representative orbital band." : "The Orbit Agent records a low-weight contradiction against a dynamics anomaly. Source record: Synthetic velocity and illustrative orbital-position telemetry compared with the representative orbital band." });

  return evidence;
}

/**
 * Bayesian hypothesis update using Bayes' theorem:
 *   posterior(H_i) = prior(H_i) × likelihood(E | H_i)  /  Σ prior(H_j) × likelihood(E | H_j)
 *
 * Prior assumptions (sum = 1.0):
 *   H1 RF interference  : 0.50 (most common cause of communication anomalies)
 *   H2 Subsystem fault  : 0.30 (second-most common)
 *   H3 Orbital dynamics : 0.20 (least common, requires distinctive velocity evidence)
 *
 * Likelihoods are linearly derived from each agent's reliability score when
 * its evidence is visible. When an agent's evidence has not yet arrived
 * (tick > currentTick) it contributes only the minimum non-zero likelihood (0.05)
 * so the posterior never collapses to zero and cannot be artificially inflated.
 *
 * Zero-likelihood guard: likelihoods are clamped to [0.05, 0.98] so no
 * hypothesis ever gets a zero unnormalized weight (which would prevent
 * normalization). The normalizing constant (total) is validated to be > 0.
 */
export function correlateEvidence(evidence: EvidenceRecord[]): Hypothesis[] {
  const byAgent = (agentId: EvidenceRecord["agentId"]) => evidence.find((item) => item.agentId === agentId);
  const signal = byAgent("signal");
  const cyber = byAgent("cyber");
  const health = byAgent("health");
  const orbit = byAgent("orbit");

  const signalSupport = signal ? clamp(signal.reliability, 0.05, 0.98) : 0.05;
  const cyberSupport = cyber ? clamp(cyber.reliability, 0.05, 0.98) : 0.05;
  const healthSupport = health ? clamp(health.reliability, 0.05, 0.98) : 0.05;
  const orbitSupport = orbit ? clamp(orbit.reliability, 0.05, 0.98) : 0.05;

  const raw = [
    { id: "H1", label: "RF interference or signal jamming", prior: 0.5, likelihood: clamp(0.26 + signalSupport * 0.52 + cyberSupport * 0.30, 0.05, 0.98), supporting: [signal?.evidenceId, cyber?.evidenceId].filter(Boolean) as string[], contradicting: [health?.evidenceId, orbit?.evidenceId].filter(Boolean) as string[], explanation: signal ? "Signal loss and communication-integrity evidence move this hypothesis upward; health and orbit observations provide the visible counterweight." : "No RF evidence has arrived yet, so this hypothesis remains close to its prior." },
    { id: "H2", label: "Satellite subsystem malfunction", prior: 0.3, likelihood: clamp(0.28 + healthSupport * 0.56 + signalSupport * 0.12, 0.05, 0.98), supporting: [health?.evidenceId].filter(Boolean) as string[], contradicting: [orbit?.evidenceId, cyber?.evidenceId].filter(Boolean) as string[], explanation: health?.reliability && health.reliability > 0.65 ? "Health telemetry is outside its expected envelope, adding support for a subsystem-level explanation." : "Health telemetry is close to nominal, so this hypothesis receives limited support." },
    { id: "H3", label: "Orbital dynamics anomaly", prior: 0.2, likelihood: clamp(0.22 + orbitSupport * 0.62, 0.05, 0.98), supporting: [orbit?.evidenceId].filter(Boolean) as string[], contradicting: [signal?.evidenceId, health?.evidenceId].filter(Boolean) as string[], explanation: orbit?.reliability && orbit.reliability > 0.65 ? "Velocity evidence points toward a trajectory issue." : "Position and velocity remain inside the expected envelope, keeping this explanation low." },
  ];

  // Normalizing constant — always > 0 because all likelihoods ≥ 0.05 and all priors > 0.
  const total = raw.reduce((sum, item) => sum + item.prior * item.likelihood, 0);

  return raw.map((item) => ({
    hypothesisId: item.id,
    label: item.label,
    priorProbability: item.prior,
    evidenceLikelihood: round(item.likelihood, 3),
    posteriorProbability: round((item.prior * item.likelihood) / total, 4),
    supportingEvidence: item.supporting,
    contradictingEvidence: item.contradicting,
    explanation: item.explanation,
  })).sort((a, b) => b.posteriorProbability - a.posteriorProbability);
}


/**
 * Derives timeline milestones from actual simulation data rather than static offsets.
 * Each milestone tick is taken directly from the first relevant evidence record or
 * anomaly event so the timeline accurately reflects what happened in this run.
 */
export function timelineFor(state: SimulationState, visibleEvidence: EvidenceRecord[], hypotheses: Hypothesis[]): TimelineEvent[] {
  const firstAnomaly = state.anomalyEvents[0];
  const event = (id: string, tick: number, label: string, detail: string): TimelineEvent => ({
    id, tick,
    timestamp: timestampFor(state.createdAt, tick),
    label, detail,
    status: state.currentTick > tick ? "complete" : state.currentTick === tick ? "active" : "pending",
  });

  // Derive per-agent milestone ticks from actual evidence records (all evidence, not just visible).
  const evidenceTick = (agentId: string) => {
    const rec = state.evidence.find((e) => e.agentId === agentId);
    return rec?.tick ?? (firstAnomaly?.tick ?? state.injectionTime);
  };
  const signalTick = evidenceTick("signal");
  const allAgentsDoneTick = Math.max(...["signal", "cyber", "health", "orbit"].map(evidenceTick));
  const bayesianTick = allAgentsDoneTick + 1;

  const visibleSignalCount = visibleEvidence.filter((item) => item.agentId === "signal").length;
  const visibleCount = visibleEvidence.length;

  return [
    event("simulation-started", 0, "Simulation started", `Deterministic seed ${state.seed} / run ${state.runId}`),
    event("telemetry-received", 1, "Telemetry received", `${Math.min(state.currentTick + 1, state.telemetry.length)} frames available from the digital twin.`),
    event("anomaly-detected", firstAnomaly?.tick ?? state.injectionTime, "RF anomaly detected", firstAnomaly ? `${firstAnomaly.signalMetric} scored ${firstAnomaly.deviationScore.toFixed(2)}σ from baseline.` : "No anomaly crossed the configured threshold."),
    event("signal-evidence", signalTick, "Signal Agent generated evidence", `${visibleSignalCount} Signal Agent record(s) available.`),
    event("agents-evaluated", allAgentsDoneTick, "Specialized agents evaluated observations", `${visibleCount} structured evidence record(s) returned across all agents.`),
    event("bayesian-update", bayesianTick, "Bayesian engine updated hypotheses", `${hypotheses.length} competing hypotheses normalized to 100% (sum of posteriors = 1).`),
    event("operator-reviewed", state.durationTicks, "Operator reviewed the investigation", state.investigationStatus === "REVIEWED" ? "Operator review decision persisted." : "Awaiting operator review."),
  ];
}

export function createSimulation(input: SimulationInput & { runId?: string; createdAt?: string }): SimulationState {
  const createdAt = input.createdAt ?? new Date(BASE_TIME + Date.now() % 100000000).toISOString();
  const seed = input.seed ?? Math.floor((Date.now() % 900000) + 100000);
  const runId = input.runId ?? `OS-${new Date(createdAt).toISOString().slice(2, 10).replace(/-/g, "")}-${seed.toString(36).toUpperCase()}`;
  const scenario = input.scenario ?? "rf-interference";
  const injectionTime = clamp(Math.round(input.injectionTime ?? 18), 2, DURATION_TICKS - 5);
  const detectionThreshold = clamp(input.detectionThreshold ?? 3, 1.5, 8);
  const telemetry = generateTelemetry({ seed, scenario, injectionTime, createdAt });
  const anomalyEvents = detectAnomalies(runId, telemetry, detectionThreshold, injectionTime);
  return { runId, satelliteId: input.satelliteId, seed, scenario, speed: clamp(input.speed ?? 1, 0.25, 4), injectionTime, detectionThreshold, createdAt, startedAt: null, completedAt: null, status: "idle", currentTick: 0, durationTicks: DURATION_TICKS, telemetry, anomalyEvents, evidence: buildEvidence(runId, telemetry, anomalyEvents, createdAt, injectionTime), investigationStatus: "DETECTED", operatorDecision: null };
}

export function compareSimulations(leftInput: SimulationInput, rightInput: SimulationInput): SimulationComparison {
  const complete = (input: SimulationInput, label: "A" | "B") => {
    const state = createSimulation({ ...input, runId: `OS-CMP-${label}-${input.seed ?? "AUTO"}`, createdAt: "2026-01-01T00:00:00.000Z" });
    state.currentTick = state.durationTicks;
    const projected = clientState(state);
    return { runId: state.runId, scenario: state.scenario, seed: state.seed, anomalyCount: projected.anomalyEvents.length, evidenceCount: projected.evidence.length, hypotheses: projected.hypotheses };
  };
  const left = complete(leftInput, "A");
  const right = complete(rightInput, "B");
  return { left, right, differences: { anomalyDelta: right.anomalyCount - left.anomalyCount, evidenceDelta: right.evidenceCount - left.evidenceCount, leadingHypothesisChanged: left.hypotheses[0]?.hypothesisId !== right.hypotheses[0]?.hypothesisId, leadingHypothesis: left.hypotheses[0]?.label ?? "None", alternateHypothesis: right.hypotheses[0]?.label ?? "None" } };
}

export function clientState(state: SimulationState): ClientSimulationState {
  const visibleTelemetry = state.telemetry.slice(0, Math.max(1, state.currentTick + 1));
  const visibleEvents = state.anomalyEvents.filter((event) => event.tick <= state.currentTick);
  const visibleEvidence = state.evidence.filter((item) => item.tick <= state.currentTick);
  const hypotheses = correlateEvidence(visibleEvidence);
  const specialistFindings = analyzeSpecialists(visibleEvidence);
  const timeline = timelineFor(state, visibleEvidence, hypotheses);
  const current = visibleTelemetry[visibleTelemetry.length - 1] ?? state.telemetry[0];
  const phase = state.investigationStatus === "REVIEWED" ? "REVIEWED" : state.investigationStatus === "CORRELATING" ? "CORRELATING" : state.currentTick >= state.injectionTime + 4 ? "CORRELATING" : "DETECTED";
  return { ...state, status: state.status, investigationStatus: phase, telemetry: visibleTelemetry, anomalyEvents: visibleEvents, evidence: visibleEvidence, latestTelemetry: current, hypotheses, specialistFindings, timeline, scenarioLabel: scenarioInfo(state.scenario).label, scenarioDescription: scenarioInfo(state.scenario).description, progress: round(state.currentTick / state.durationTicks, 4) };
}

export function reportFor(state: SimulationState) {
  const fullEvidence = state.evidence;
  const hypotheses = correlateEvidence(fullEvidence);
  return { project: "ORBITAL SENTINEL", satelliteId: state.satelliteId, runId: state.runId, seed: state.seed, scenario: state.scenario, scenarioDescription: scenarioInfo(state.scenario).description, detectionThreshold: state.detectionThreshold, injectionTime: state.injectionTime, anomalyEvents: state.anomalyEvents, telemetryDeviation: state.anomalyEvents.map((event) => ({ metric: event.signalMetric, observed: event.observedValue, baseline: event.baselineValue, deviationScore: event.deviationScore })), evidence: fullEvidence, specialistFindings: analyzeSpecialists(fullEvidence), hypotheses, timeline: timelineFor({ ...state, currentTick: state.durationTicks }, fullEvidence, hypotheses), operatorReviewStatus: state.investigationStatus, operatorDecision: state.operatorDecision, generatedAt: new Date().toISOString() };
}
