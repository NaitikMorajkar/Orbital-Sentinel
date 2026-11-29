import { describe, expect, it } from "vitest";
import { clientState, createSimulation } from "./simulation";
import { buildMissionCommander } from "./missionCommander";

describe("Mission Commander reasoning layer", () => {
  it("collects all four agent findings from the existing simulation state", () => {
    const state = createSimulation({ scenario: "multiple", seed: 1234, injectionTime: 8 });
    const view = buildMissionCommander(clientState({ ...state, currentTick: state.durationTicks }));
    expect(view?.agents.map((agent) => agent.agentId)).toEqual(["signal", "cyber", "health", "orbit"]);
    expect(view?.agents.every((agent) => agent.status === "reporting")).toBe(true);
    expect(view?.agents.every((agent) => agent.provenance.includes("Synthetic"))).toBe(true);
  });

  it("surfaces the existing Bayesian ranking and explains support versus contradiction", () => {
    const state = createSimulation({ scenario: "rf-interference", seed: 42, injectionTime: 8 });
    const view = buildMissionCommander(clientState({ ...state, currentTick: state.durationTicks }));
    expect(view?.hypotheses).toHaveLength(3);
    const lead = view?.hypotheses[0];
    expect(lead).toBeDefined();
    if (!lead) return;
    expect(lead.hypothesis.posteriorProbability).toBeGreaterThan(0);
    expect(lead.hypothesis.explanation).toBeTruthy();
    expect(lead.supportCount + lead.contradictionCount).toBeGreaterThan(0);
    expect(view?.summary).toContain("posterior support");
  });

  it("produces operator recommendations and an explicit non-live integrity boundary", () => {
    const state = createSimulation({ scenario: "normal", seed: 99, injectionTime: 8 });
    const view = buildMissionCommander(clientState({ ...state, currentTick: state.durationTicks }));
    expect(view?.recommendations.length).toBeGreaterThanOrEqual(2);
    expect(view?.trail.length).toBeGreaterThan(0);
    expect(view?.scopeNote).toContain("deterministic synthetic outputs");
    expect(view?.scopeNote).toContain("No live spacecraft telemetry");
  });

  it("returns no commander model for an empty state so the UI can render its empty state", () => {
    expect(buildMissionCommander(null)).toBeNull();
  });
});
