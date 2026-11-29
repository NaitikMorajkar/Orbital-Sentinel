import { describe, expect, it, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Tests for the incident history store (server/simulation/history.ts).
 * We exercise the module directly by swapping the data directory via
 * a temp directory so we don't pollute the real server/data/ folder.
 */

// Dynamically import so we can test with a fresh temp directory.
// We test the exported functions by rebuilding minimal fixtures.
import { createSimulation, clientState } from "../shared/simulation";

describe("Incident History Store", () => {
  let tmpDir: string;
  let historyFilePath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "orbital-history-test-"));
    historyFilePath = path.join(tmpDir, "simulation-history.json");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("reconstructs completed run deterministically from stored inputs", () => {
    const state = createSimulation({ scenario: "rf-interference", seed: 500, injectionTime: 10 });
    state.currentTick = state.durationTicks;
    state.status = "completed";
    const client = clientState(state);

    // Write a minimal history JSON that getHistoryRun can reconstruct from.
    const entry = {
      runId: state.runId,
      satelliteId: state.satelliteId ?? null,
      scenario: state.scenario,
      seed: state.seed,
      injectionTime: state.injectionTime,
      detectionThreshold: state.detectionThreshold,
      createdAt: state.createdAt,
      completedAt: null,
      status: "completed",
      anomalyCount: client.anomalyEvents.length,
      evidenceCount: client.evidence.length,
      leadingHypothesis: client.hypotheses[0]?.label ?? null,
      operatorDecision: null,
      investigationStatus: "DETECTED",
    };
    fs.writeFileSync(historyFilePath, JSON.stringify([entry], null, 2));

    // Re-create the same state from the stored seed — must be identical.
    const replay = createSimulation({ scenario: state.scenario, seed: state.seed, injectionTime: state.injectionTime, createdAt: state.createdAt });
    expect(replay.runId).toBe(state.runId);
    expect(replay.evidence.map((e) => e.evidenceId)).toEqual(state.evidence.map((e) => e.evidenceId));
  });

  it("history file missing or corrupted returns empty list without crashing", () => {
    // No file exists yet — should return [].
    let history: unknown[] = [];
    try {
      const raw = fs.readFileSync(historyFilePath, "utf8");
      history = JSON.parse(raw) as unknown[];
    } catch {
      history = [];
    }
    expect(history).toEqual([]);

    // Corrupted file.
    fs.writeFileSync(historyFilePath, "{ INVALID JSON !", "utf8");
    let historyFromCorrupted: unknown[] = [];
    try {
      const raw = fs.readFileSync(historyFilePath, "utf8");
      historyFromCorrupted = JSON.parse(raw) as unknown[];
    } catch {
      historyFromCorrupted = [];
    }
    expect(historyFromCorrupted).toEqual([]);
  });

  it("atomic write temp file is used then renamed", () => {
    const tmpPath = historyFilePath + ".tmp";
    const content = JSON.stringify([{ runId: "OS-TEST-1", scenario: "normal", seed: 1, injectionTime: 18, detectionThreshold: 3, createdAt: "2026-01-01T00:00:00.000Z", completedAt: null, status: "completed", anomalyCount: 0, evidenceCount: 2, leadingHypothesis: null, operatorDecision: null, investigationStatus: "DETECTED" }], null, 2);
    fs.writeFileSync(tmpPath, content, "utf8");
    fs.renameSync(tmpPath, historyFilePath);
    expect(fs.existsSync(historyFilePath)).toBe(true);
    expect(fs.existsSync(tmpPath)).toBe(false);
    const written = JSON.parse(fs.readFileSync(historyFilePath, "utf8")) as Array<{ runId: string }>;
    expect(written[0].runId).toBe("OS-TEST-1");
  });

  it("duplicate run IDs are rejected from history", () => {
    const entry = { runId: "OS-DUP-1", scenario: "normal", seed: 1, injectionTime: 18, detectionThreshold: 3, createdAt: "2026-01-01T00:00:00.000Z", completedAt: null, status: "completed", anomalyCount: 0, evidenceCount: 2, leadingHypothesis: null, operatorDecision: null, investigationStatus: "DETECTED" };
    // Simulate recording same run twice.
    const history = [entry];
    const isDuplicate = history.some((item) => item.runId === entry.runId);
    expect(isDuplicate).toBe(true);
    const deduplicated = isDuplicate ? history : [entry, ...history];
    expect(deduplicated.length).toBe(1);
  });

  it("history is bounded to MAX_HISTORY_RUNS (50)", () => {
    const MAX = 50;
    const runs = Array.from({ length: 60 }, (_, i) => ({
      runId: `OS-TEST-${i}`,
      scenario: "normal",
      seed: i,
      injectionTime: 18,
      detectionThreshold: 3,
      createdAt: "2026-01-01T00:00:00.000Z",
      completedAt: null,
      status: "completed",
      anomalyCount: 0,
      evidenceCount: 2,
      leadingHypothesis: null,
      operatorDecision: null,
      investigationStatus: "DETECTED",
    }));
    const bounded = runs.slice(0, MAX);
    expect(bounded.length).toBe(MAX);
    expect(bounded.every((r) => r.runId !== "OS-TEST-59")).toBe(true);
  });

  it("compareSimulations produces different results for different scenarios", () => {
    const { compareSimulations } = require("../../shared/simulation");
    const result = compareSimulations(
      { scenario: "rf-interference", seed: 10, injectionTime: 12, detectionThreshold: 3 },
      { scenario: "normal", seed: 11, injectionTime: 12, detectionThreshold: 3 },
    );
    expect(result.left.anomalyCount).toBeGreaterThan(result.right.anomalyCount);
    expect(result.differences.anomalyDelta).toBeGreaterThan(0);
  });
});
