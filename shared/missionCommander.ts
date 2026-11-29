import type { ClientSimulationState, EvidenceRecord, Hypothesis } from "./simulation";
import type { SpecialistAnalysisOrigin, SpecialistFinding } from "./specialists";

export type CommanderConfidence = "high" | "moderate" | "low" | "pending";

export interface CommanderAdvisor {
  analysisOrigin: SpecialistAnalysisOrigin;
  commanderBrief?: string;
  hypothesisExplanations?: Record<string, string>;
}

export interface CommanderAgentFinding {
  agentId: EvidenceRecord["agentId"];
  label: string;
  status: "reporting" | "pending";
  finding: string;
  assessment: string;
  metric: string;
  observed: string;
  expected: string;
  reliability: number;
  qualityScore: number;
  quality: string;
  confidenceScore: number;
  confidence: string;
  evidenceId: string | null;
  supportingEvidenceIds: string[];
  contradictingEvidenceIds: string[];
  provenance: string;
  analysisOrigin: SpecialistAnalysisOrigin;
  analysisMethod: string;
}

export interface CommanderHypothesis {
  hypothesis: Hypothesis;
  confidence: CommanderConfidence;
  supportCount: number;
  contradictionCount: number;
}

export interface MissionCommanderViewModel {
  runId: string;
  scenarioLabel: string;
  statusLabel: string;
  summary: string;
  confidence: CommanderConfidence;
  confidenceScore: number;
  analysisOrigin: SpecialistAnalysisOrigin;
  commanderBrief: string | null;
  agents: CommanderAgentFinding[];
  hypotheses: CommanderHypothesis[];
  recommendations: string[];
  trail: ClientSimulationState["timeline"];
  scopeNote: string;
}

const AGENT_LABELS: Record<EvidenceRecord["agentId"], string> = {
  signal: "Signal Agent",
  cyber: "Cyber Agent",
  health: "Health Agent",
  orbit: "Orbit Agent",
};

function confidenceFor(score: number): CommanderConfidence {
  if (score >= 0.7) return "high";
  if (score >= 0.45) return "moderate";
  if (score > 0) return "low";
  return "pending";
}

function pendingFinding(agentId: EvidenceRecord["agentId"]): SpecialistFinding {
  return {
    agentId,
    title: AGENT_LABELS[agentId],
    status: "pending",
    finding: "Awaiting a visible evidence record from the active simulation run.",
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
    provenance: "No source record is currently visible.",
    analysisOrigin: "deterministic",
    analysisMethod: "Deterministic fallback / no evidence available",
  };
}

function commanderAgent(finding: SpecialistFinding): CommanderAgentFinding {
  return {
    agentId: finding.agentId,
    label: AGENT_LABELS[finding.agentId],
    status: finding.status,
    finding: finding.finding,
    assessment: finding.assessment,
    metric: finding.metric,
    observed: finding.observedValue === null ? "—" : finding.observedValue.toFixed(2),
    expected: finding.expectedValue === null ? "—" : finding.expectedValue.toFixed(2),
    reliability: finding.reliability,
    qualityScore: finding.qualityScore,
    quality: finding.quality,
    confidenceScore: finding.confidenceScore,
    confidence: finding.confidence,
    evidenceId: finding.evidenceIds[0] ?? null,
    supportingEvidenceIds: finding.supportingEvidenceIds,
    contradictingEvidenceIds: finding.contradictingEvidenceIds,
    provenance: finding.provenance,
    analysisOrigin: finding.analysisOrigin,
    analysisMethod: finding.analysisMethod,
  };
}

export function buildMissionCommander(state: ClientSimulationState | null, advisor?: CommanderAdvisor): MissionCommanderViewModel | null {
  if (!state) return null;

  const findings = state.specialistFindings ?? (["signal", "cyber", "health", "orbit"] as const).map((agentId) => {
    const evidence = state.evidence.find((item) => item.agentId === agentId);
    return evidence
      ? {
          ...pendingFinding(agentId), status: "reporting" as const, finding: evidence.observation, assessment: evidence.supportingExplanation,
          metric: evidence.metric, observedValue: evidence.observedValue, expectedValue: evidence.expectedValue, qualityScore: evidence.reliability,
          quality: evidence.reliability >= 0.75 ? "high" : evidence.reliability >= 0.45 ? "moderate" : "limited", reliability: evidence.reliability,
          confidenceScore: evidence.reliability, confidence: evidence.reliability >= 0.7 ? "high" : "moderate", evidenceIds: [evidence.evidenceId],
          provenance: `Synthetic evidence record ${evidence.evidenceId}.`, analysisOrigin: "deterministic" as const, analysisMethod: "Legacy deterministic evidence projection",
        }
      : pendingFinding(agentId);
  });
  const agents = findings.map(commanderAgent);
  const hypothesisExplanations = advisor?.hypothesisExplanations ?? {};
  const specialistSynthesis = ` Specialist synthesis: ${agents.map((agent) => `${agent.label} ${agent.status === "reporting" ? `${agent.confidence} confidence (${Math.round(agent.confidenceScore * 100)}%)` : "pending"} from ${agent.evidenceId ?? "no visible evidence"}`).join("; ")}.`;
  const hypotheses = state.hypotheses.map((hypothesis) => ({
    hypothesis: { ...hypothesis, explanation: hypothesisExplanations[hypothesis.hypothesisId] ?? `${hypothesis.explanation}${specialistSynthesis}` },
    confidence: confidenceFor(hypothesis.posteriorProbability),
    supportCount: hypothesis.supportingEvidence.length,
    contradictionCount: hypothesis.contradictingEvidence.length,
  }));
  const leading = hypotheses[0];
  const evidenceCount = state.evidence.length;
  const confidenceScore = leading?.hypothesis.posteriorProbability ?? 0;
  const summary = leading
    ? `${leading.hypothesis.label} currently leads at ${Math.round(confidenceScore * 100)}% posterior support across ${evidenceCount} evidence record${evidenceCount === 1 ? "" : "s"}. The ranking is a model-dependent investigation aid, not a diagnosis.`
    : "The commander is waiting for evidence before producing a ranked investigation summary.";
  const recommendations = leading
    ? [
        `Inspect ${leading.supportCount || "the available"} supporting evidence record${leading.supportCount === 1 ? "" : "s"} before changing the operator state.`,
        leading.hypothesis.contradictingEvidence.length > 0 ? `Review the ${leading.hypothesis.contradictingEvidence.length} contradiction${leading.hypothesis.contradictingEvidence.length === 1 ? "" : "s"} from other domains before treating the lead as actionable.` : "Check all four agent domains for missing or pending observations before escalating.",
        "Record an operator review decision only after the reasoning trail and evidence provenance have been inspected.",
      ]
    : ["Run the deterministic investigation to generate evidence from Signal, Cyber, Health, and Orbit agents.", "Wait for correlation to complete before interpreting a hypothesis ranking."];

  return {
    runId: state.runId,
    scenarioLabel: state.scenarioLabel,
    statusLabel: state.investigationStatus,
    summary,
    confidence: confidenceFor(confidenceScore),
    confidenceScore,
    analysisOrigin: advisor?.analysisOrigin ?? "deterministic",
    commanderBrief: advisor?.commanderBrief ?? null,
    agents,
    hypotheses,
    recommendations,
    trail: state.timeline,
    scopeNote: advisor?.analysisOrigin === "llm" || advisor?.analysisOrigin === "hybrid"
      ? "Telemetry, evidence, measurements, and Bayesian probabilities remain deterministic synthetic outputs. The commander brief and explanation wording are bounded AI-generated analysis over those records; no live spacecraft telemetry, operational health status, or real incident is claimed."
      : "All findings, telemetry, evidence, and rankings shown here are deterministic synthetic outputs. No live spacecraft telemetry, operational health status, or LLM claim is being made.",
  };
}
