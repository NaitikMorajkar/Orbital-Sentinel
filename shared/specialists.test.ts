import { describe, expect, it } from "vitest";
import { clientState, createSimulation } from "./simulation";
import { analyzeSpecialists } from "./specialists";

describe("structured specialist investigation findings", () => {
  it("returns one structured finding for Signal, Cyber, Health, and Orbit", () => {
    const simulation = createSimulation({ scenario: "multiple", seed: 7001, injectionTime: 6 });
    const state = clientState({ ...simulation, currentTick: simulation.durationTicks });
    expect(state.specialistFindings.map((finding) => finding.agentId)).toEqual(["signal", "cyber", "health", "orbit"]);
    expect(state.specialistFindings.every((finding) => finding.status === "reporting")).toBe(true);
    expect(state.specialistFindings.every((finding) => finding.provenance.includes("Source record"))).toBe(true);
  });

  it("scores evidence quality and confidence without fabricating measurements", () => {
    const simulation = createSimulation({ scenario: "normal", seed: 7002, injectionTime: 6 });
    const state = clientState({ ...simulation, currentTick: simulation.durationTicks });
    for (const finding of state.specialistFindings) {
      expect(finding.analysisOrigin).toBe("deterministic");
      expect(finding.qualityScore).toBeGreaterThanOrEqual(0);
      expect(finding.qualityScore).toBeLessThanOrEqual(1);
      expect(finding.confidenceScore).toBeGreaterThanOrEqual(0);
      expect(finding.confidenceScore).toBeLessThanOrEqual(1);
      if (finding.evidenceIds.length > 0) {
        const source = simulation.evidence.find((item) => item.evidenceId === finding.evidenceIds[0]);
        expect(finding.observedValue).toBe(source?.observedValue);
        expect(finding.expectedValue).toBe(source?.expectedValue);
      }
    }
  });

  it("separates domain-supporting and contradicting links for nominal evidence", () => {
    const simulation = createSimulation({ scenario: "normal", seed: 7003, injectionTime: 6 });
    const findings = analyzeSpecialists(simulation.evidence);
    const health = findings.find((finding) => finding.agentId === "health");
    const orbit = findings.find((finding) => finding.agentId === "orbit");
    expect(health?.contradictingEvidenceIds.length).toBeGreaterThan(0);
    expect(orbit?.contradictingEvidenceIds.length).toBeGreaterThan(0);
    expect(findings.every((finding) => finding.supportingEvidenceIds.every((id) => finding.evidenceIds.includes(id)))).toBe(true);
    expect(findings.every((finding) => finding.contradictingEvidenceIds.every((id) => finding.evidenceIds.includes(id)))).toBe(true);
  });

  it("labels missing visible evidence as deterministic pending rather than inventing a finding", () => {
    const simulation = createSimulation({ scenario: "rf-interference", seed: 7004, injectionTime: 20 });
    const state = clientState({ ...simulation, currentTick: 0 });
    const health = state.specialistFindings.find((finding) => finding.agentId === "health");
    expect(health?.status).toBe("pending");
    expect(health?.analysisOrigin).toBe("deterministic");
    expect(health?.evidenceIds).toEqual([]);
    expect(health?.observedValue).toBeNull();
  });

  it("enforces defensive-only, evidence-driven boundaries for the Cyber Specialist Agent", () => {
    const simulation = createSimulation({ scenario: "multiple", seed: 7005, injectionTime: 6 });
    const state = clientState({ ...simulation, currentTick: simulation.durationTicks });
    const cyber = state.specialistFindings.find((finding) => finding.agentId === "cyber");

    expect(cyber).toBeDefined();
    expect(cyber?.analysisOrigin).toBe("deterministic");
    expect(cyber?.provenance.toLowerCase()).toContain("synthetic");
    expect(cyber?.evidenceIds.length).toBeGreaterThan(0);
    const serialized = JSON.stringify(cyber).toLowerCase();
    expect(serialized).not.toContain("exploit");
    expect(serialized).not.toContain("transmit command");
    expect(serialized).not.toContain("penetration");
  });
});
