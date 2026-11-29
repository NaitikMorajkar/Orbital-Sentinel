import { describe, expect, it } from "vitest";
import {
  clientState,
  compareSimulations,
  correlateEvidence,
  createSimulation,
  detectAnomalies,
  generateTelemetry,
  type EvidenceRecord,
} from "./simulation";

describe("Orbital Sentinel simulation engine", () => {
  it("generates deterministic nominal telemetry", () => {
    const first = generateTelemetry({ seed: 123456, scenario: "normal", injectionTime: 18, createdAt: "2026-01-01T00:00:00.000Z" });
    const second = generateTelemetry({ seed: 123456, scenario: "normal", injectionTime: 18, createdAt: "2026-01-01T00:00:00.000Z" });
    expect(first).toEqual(second);
    expect(first).toHaveLength(49);
    expect(first.every((point) => point.temperature > 15 && point.temperature < 30)).toBe(true);
  });

  it("detects RF anomalies only after injection and thresholding", () => {
    const telemetry = generateTelemetry({ seed: 42, scenario: "rf-interference", injectionTime: 8, createdAt: "2026-01-01T00:00:00.000Z" });
    const events = detectAnomalies("OS-TEST", telemetry, 2.5, 8);
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((event) => event.tick >= 8 && event.deviationScore >= 2.5)).toBe(true);
  });

  it("keeps evidence tied to the same run and agent contract", () => {
    const state = createSimulation({ scenario: "multiple", seed: 99, injectionTime: 8 });
    expect(state.evidence.length).toBeGreaterThanOrEqual(2);
    expect(state.evidence.every((item) => item.runId === state.runId)).toBe(true);
    expect(new Set(state.evidence.map((item) => item.agentId))).toEqual(new Set(["health", "orbit", "signal", "cyber"]));
  });

  it("normalizes Bayesian posterior probabilities", () => {
    const evidence: EvidenceRecord[] = [
      { evidenceId: "e1", agentId: "signal", runId: "r", tick: 1, timestamp: "2026-01-01T00:00:01.000Z", observation: "signal loss", metric: "signalStrength", observedValue: -84, expectedValue: -68, reliability: 0.9, supportingExplanation: "rf" },
      { evidenceId: "e2", agentId: "cyber", runId: "r", tick: 1, timestamp: "2026-01-01T00:00:01.000Z", observation: "packet loss", metric: "packetLoss", observedValue: 9, expectedValue: 0.3, reliability: 0.8, supportingExplanation: "link" },
    ];
    const hypotheses = correlateEvidence(evidence);
    expect(hypotheses).toHaveLength(3);
    expect(hypotheses.reduce((sum, hypothesis) => sum + hypothesis.posteriorProbability, 0)).toBeCloseTo(1, 3);
    expect(hypotheses[0].supportingEvidence).toContain("e1");
  });

  it("supports deterministic replay and persisted investigation transitions", () => {
    const state = createSimulation({ scenario: "signal-degradation", seed: 777, injectionTime: 10 });
    const replay = createSimulation({ scenario: state.scenario, seed: state.seed, injectionTime: state.injectionTime, createdAt: state.createdAt });
    expect(replay.runId).toBe(state.runId);
    expect(replay.telemetry).toEqual(state.telemetry);
    const correlating = clientState({ ...state, currentTick: 20, investigationStatus: "CORRELATING" });
    expect(correlating.investigationStatus).toBe("CORRELATING");
    const reviewed = clientState({ ...state, currentTick: 20, investigationStatus: "REVIEWED" });
    expect(reviewed.investigationStatus).toBe("REVIEWED");
  });

  it("compares two generated runs without mutating the active run", () => {
    const comparison = compareSimulations(
      { scenario: "rf-interference", seed: 10, injectionTime: 12, detectionThreshold: 3 },
      { scenario: "normal", seed: 11, injectionTime: 12, detectionThreshold: 3 },
    );
    expect(comparison.left.runId).not.toBe(comparison.right.runId);
    expect(comparison.left.anomalyCount).toBeGreaterThan(comparison.right.anomalyCount);
    expect(comparison.differences.leadingHypothesis).toBeTruthy();
  });

  // ── Sequential Evidence Integrity ──────────────────────────────────────────

  it("evidence ticks are non-decreasing and staggered across agents", () => {
    const state = createSimulation({ scenario: "rf-interference", seed: 1234, injectionTime: 10 });
    const agentOrder = ["signal", "cyber", "health", "orbit"] as const;
    const ticks = agentOrder.map((agent) => state.evidence.find((e) => e.agentId === agent)?.tick ?? -1);
    console.log("DEBUG state.evidence:", JSON.stringify(state.evidence.map(e => ({agentId:e.agentId,tick:e.tick}))), "firstTick=", Math.min(...state.evidence.map((e)=>e.tick)));
    // Each agent that has evidence must have a tick >= its predecessor.
    for (let i = 1; i < ticks.length; i++) {
      if (ticks[i] > -1 && ticks[i - 1] > -1) {
        console.log(`DEBUG tick ${i}: ${ticks[i]} >= ${ticks[i-1]}?`, ticks[i] >= ticks[i-1]);
        expect(ticks[i]).toBeGreaterThanOrEqual(ticks[i - 1]);
      }
    }
  });

  it("clientState withholds future evidence during replay", () => {
    const state = createSimulation({ scenario: "multiple", seed: 42, injectionTime: 15 });
    // Find the first agent tick.
    const firstTick = Math.min(...state.evidence.map((e) => e.tick));
    console.log("DEBUG multiple seed42 injection15 firstTick=", firstTick, "evidence ticks:", JSON.stringify(state.evidence.map(e => ({agentId:e.agentId,tick:e.tick}))), "durationTicks=", state.durationTicks);
    // At tick before any evidence arrives, no evidence is visible.
    const earlyState = clientState({ ...state, currentTick: firstTick - 1 });
    expect(earlyState.evidence.length).toBe(0);
    // At full completion, all evidence is visible.
    const fullState = clientState({ ...state, currentTick: state.durationTicks });
    expect(fullState.evidence.length).toBe(state.evidence.length);
  });

  it("specialist findings are empty before evidence arrives", () => {
    const state = createSimulation({ scenario: "rf-interference", seed: 999, injectionTime: 20 });
    const earlyState = clientState({ ...state, currentTick: 0, status: "running" });
    // Before any evidence tick, no specialist should be in 'reporting' status.
    for (const finding of earlyState.specialistFindings) {
      expect(finding.status).toBe("pending");
    }
  });

  it("specialist findings update progressively as evidence arrives", () => {
    const state = createSimulation({ scenario: "multiple", seed: 7, injectionTime: 10 });
    const signalEvidence = state.evidence.find((e) => e.agentId === "signal");
    if (!signalEvidence) return; // Skip if scenario has no signal event.
    const afterSignal = clientState({ ...state, currentTick: signalEvidence.tick });
    const signalFinding = afterSignal.specialistFindings.find((f) => f.agentId === "signal");
    expect(signalFinding?.status).toBe("reporting");
    // The orbit agent (last staggered tick) should still be pending.
    const orbitEvidence = state.evidence.find((e) => e.agentId === "orbit");
    if (orbitEvidence && orbitEvidence.tick > signalEvidence.tick) {
      const orbitFinding = afterSignal.specialistFindings.find((f) => f.agentId === "orbit");
      expect(orbitFinding?.status).toBe("pending");
    }
  });

  it("evidence IDs, provenance, and runId are preserved identically on replay", () => {
    const state1 = createSimulation({ scenario: "sensor-malfunction", seed: 5050, injectionTime: 12, createdAt: "2026-11-01T00:00:00.000Z" });
    const state2 = createSimulation({ scenario: "sensor-malfunction", seed: 5050, injectionTime: 12, createdAt: "2026-11-01T00:00:00.000Z" });
    expect(state1.evidence.map((e) => e.evidenceId)).toEqual(state2.evidence.map((e) => e.evidenceId));
    expect(state1.evidence.map((e) => e.supportingExplanation)).toEqual(state2.evidence.map((e) => e.supportingExplanation));
    expect(state1.evidence.map((e) => e.provenance ?? null)).toEqual(state2.evidence.map((e) => e.provenance ?? null));
  });

  // ── Bayesian Integrity ─────────────────────────────────────────────────────

  it("Bayesian posteriors sum to exactly 1 with zero visible evidence", () => {
    const hypotheses = correlateEvidence([]);
    const sum = hypotheses.reduce((s, h) => s + h.posteriorProbability, 0);
    expect(sum).toBeCloseTo(1, 3);
  });

  it("Bayesian posteriors sum to exactly 1 with all four agents present", () => {
    const state = createSimulation({ scenario: "multiple", seed: 42, injectionTime: 10 });
    const full = clientState({ ...state, currentTick: state.durationTicks });
    const sum = full.hypotheses.reduce((s, h) => s + h.posteriorProbability, 0);
    expect(sum).toBeCloseTo(1, 3);
  });

  it("Bayesian posteriors are non-negative and ≤ 1", () => {
    for (const scenario of ["normal", "rf-interference", "multiple", "sensor-malfunction"] as const) {
      const state = createSimulation({ scenario, seed: 100, injectionTime: 10 });
      const full = clientState({ ...state, currentTick: state.durationTicks });
      for (const h of full.hypotheses) {
        expect(h.posteriorProbability).toBeGreaterThanOrEqual(0);
        expect(h.posteriorProbability).toBeLessThanOrEqual(1);
        expect(h.priorProbability).toBeGreaterThan(0);
        expect(h.evidenceLikelihood).toBeGreaterThan(0);
      }
    }
  });

  it("H1 (RF interference) is the leading hypothesis in an rf-interference scenario", () => {
    const state = createSimulation({ scenario: "rf-interference", seed: 42, injectionTime: 10 });
    const full = clientState({ ...state, currentTick: state.durationTicks });
    expect(full.hypotheses[0].hypothesisId).toBe("H1");
  });

  it("timeline milestones reflect actual evidence ticks, not static offsets", () => {
    const state = createSimulation({ scenario: "rf-interference", seed: 1, injectionTime: 15 });
    const full = clientState({ ...state, currentTick: state.durationTicks });
    const signalEvidenceTick = state.evidence.find((e) => e.agentId === "signal")?.tick ?? state.injectionTime;
    const signalMilestone = full.timeline.find((t) => t.id === "signal-evidence");
    expect(signalMilestone?.tick).toBe(signalEvidenceTick);
  });

  // ── API Backward Compatibility ─────────────────────────────────────────────

  it("clientState response preserves all existing fields", () => {
    const state = createSimulation({ scenario: "rf-interference", seed: 777, injectionTime: 10 });
    const client = clientState({ ...state, currentTick: state.durationTicks });
    expect(client).toHaveProperty("runId");
    expect(client).toHaveProperty("seed");
    expect(client).toHaveProperty("scenario");
    expect(client).toHaveProperty("evidence");
    expect(client).toHaveProperty("anomalyEvents");
    expect(client).toHaveProperty("hypotheses");
    expect(client).toHaveProperty("specialistFindings");
    expect(client).toHaveProperty("timeline");
    expect(client).toHaveProperty("progress");
    expect(client).toHaveProperty("scenarioLabel");
    expect(client).toHaveProperty("scenarioDescription");
    expect(client).toHaveProperty("latestTelemetry");
  });
});
