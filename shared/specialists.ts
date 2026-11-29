import type { EvidenceRecord } from "./simulation";

export type SpecialistAgentId = EvidenceRecord["agentId"];
export type SpecialistAnalysisOrigin = "deterministic" | "llm" | "hybrid";
export type SpecialistQuality = "high" | "moderate" | "limited" | "pending";

export interface SpecialistFinding {
  agentId: SpecialistAgentId;
  title: string;
  status: "reporting" | "pending";
  finding: string;
  assessment: string;
  metric: string;
  observedValue: number | null;
  expectedValue: number | null;
  qualityScore: number;
  quality: SpecialistQuality;
  reliability: number;
  confidenceScore: number;
  confidence: SpecialistQuality;
  supportingEvidenceIds: string[];
  contradictingEvidenceIds: string[];
  evidenceIds: string[];
  provenance: string;
  analysisOrigin: SpecialistAnalysisOrigin;
  analysisMethod: string;
}

const DOMAIN_META: Record<SpecialistAgentId, { title: string; pending: string; provenance: string }> = {
  signal: {
    title: "RF and signal integrity",
    pending: "Signal Agent is waiting for a visible RF deviation record.",
    provenance: "Synthetic RF telemetry compared with the deterministic signal baseline.",
  },
  cyber: {
    title: "Link integrity and interference indicators",
    pending: "Cyber Agent is waiting for packet-loss or frequency evidence.",
    provenance: "Synthetic packet-loss and frequency telemetry evaluated as communication-integrity indicators; no attack is declared.",
  },
  health: {
    title: "Subsystem health envelope",
    pending: "Health Agent is waiting for temperature or power evidence.",
    provenance: "Synthetic temperature and power telemetry compared with subsystem envelopes.",
  },
  orbit: {
    title: "Orbital dynamics envelope",
    pending: "Orbit Agent is waiting for velocity or position evidence.",
    provenance: "Synthetic velocity and illustrative orbital-position telemetry compared with the representative dynamics envelope.",
  },
};

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function qualityFor(score: number, hasEvidence: boolean): SpecialistQuality {
  if (!hasEvidence) return "pending";
  if (score >= 0.75) return "high";
  if (score >= 0.45) return "moderate";
  return "limited";
}

function confidenceFor(score: number, hasEvidence: boolean): SpecialistQuality {
  if (!hasEvidence) return "pending";
  if (score >= 0.75) return "high";
  if (score >= 0.45) return "moderate";
  return "limited";
}

function assessmentFor(agentId: SpecialistAgentId, evidence: EvidenceRecord) {
  const delta = Math.abs(evidence.observedValue - evidence.expectedValue);
  const outsideBaseline = delta > 0.001 && evidence.reliability >= 0.65;
  if (agentId === "signal") return outsideBaseline ? "RF behavior is materially outside the nominal amplitude envelope; inspect signal and cyber links together before escalation." : "RF evidence is present but its reliability is limited; treat it as a weak signal until corroborated.";
  if (agentId === "cyber") return outsideBaseline ? "Communication-integrity behavior is consistent with an interference indicator, but the evidence does not identify a threat actor or attack." : "Link-integrity evidence is weak or near baseline; it does not independently establish interference.";
  if (agentId === "health") return outsideBaseline ? "Subsystem telemetry is outside the health envelope; compare thermal and power evidence with signal and orbit domains." : "Health telemetry remains close to its expected envelope and currently weighs against a subsystem malfunction hypothesis.";
  return outsideBaseline ? "Velocity evidence is outside the representative dynamics envelope; validate against other domains before treating it as an orbital issue." : "Velocity and position evidence remain close to the representative envelope and currently weigh against a dynamics anomaly.";
}

function analyzeAgent(agentId: SpecialistAgentId, evidence?: EvidenceRecord): SpecialistFinding {
  const meta = DOMAIN_META[agentId];
  if (!evidence) {
    return {
      agentId,
      title: meta.title,
      status: "pending",
      finding: meta.pending,
      assessment: "No visible evidence record is available for this specialist yet.",
      metric: "PENDING",
      observedValue: null,
      expectedValue: null,
      qualityScore: 0,
      quality: "pending",
      reliability: 0,
      confidenceScore: 0,
      confidence: "pending",
      supportingEvidenceIds: [],
      contradictingEvidenceIds: [],
      evidenceIds: [],
      provenance: meta.provenance,
      analysisOrigin: "deterministic",
      analysisMethod: "Deterministic fallback / no evidence available",
    };
  }

  const deviation = Math.abs(evidence.observedValue - evidence.expectedValue);
  const normalizedDeviation = clamp(deviation / Math.max(Math.abs(evidence.expectedValue) * 0.2, 1));
  const qualityScore = Number(clamp(0.45 + evidence.reliability * 0.45 + (evidence.observation && evidence.supportingExplanation ? 0.1 : 0)).toFixed(2));
  const confidenceScore = Number(clamp(0.25 + evidence.reliability * 0.55 + normalizedDeviation * 0.2).toFixed(2));
  const supportsDomain = evidence.reliability >= 0.65 && normalizedDeviation >= 0.05;
  return {
    agentId,
    title: meta.title,
    status: "reporting",
    finding: evidence.observation,
    assessment: assessmentFor(agentId, evidence),
    metric: evidence.metric,
    observedValue: evidence.observedValue,
    expectedValue: evidence.expectedValue,
    qualityScore,
    quality: qualityFor(qualityScore, true),
    reliability: evidence.reliability,
    confidenceScore,
    confidence: confidenceFor(confidenceScore, true),
    supportingEvidenceIds: supportsDomain ? [evidence.evidenceId] : [],
    contradictingEvidenceIds: supportsDomain ? [] : [evidence.evidenceId],
    evidenceIds: [evidence.evidenceId],
    provenance: `${meta.provenance} Source record ${evidence.evidenceId}; observed at tick ${evidence.tick}.`,
    analysisOrigin: "deterministic",
    analysisMethod: "Deterministic domain rule with evidence quality and baseline-distance scoring",
  };
}

export function analyzeSpecialists(evidence: EvidenceRecord[]): SpecialistFinding[] {
  return (["signal", "cyber", "health", "orbit"] as const).map((agentId) => analyzeAgent(agentId, evidence.find((item) => item.agentId === agentId)));
}
