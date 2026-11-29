/**
 * Durable bounded incident history store.
 *
 * Persistence strategy:
 * - Writes are atomic: data is written to a `.tmp` file then renamed over the
 *   target so a crash mid-write never corrupts the existing file.
 * - Reads are fault-tolerant: a missing or corrupted file starts with an empty
 *   history rather than crashing.
 * - History is bounded to MAX_HISTORY_RUNS entries; oldest runs are evicted first.
 * - Duplicate runIds are silently rejected.
 * - The active-run file (simulation-runs.json) is never touched here.
 */
import fs from "node:fs";
import path from "node:path";
import type { ClientSimulationState, SimulationInput } from "../../shared/simulation";
import { clientState, compareSimulations, createSimulation, type SimulationComparison } from "../../shared/simulation";

const dataDir = path.resolve(import.meta.dirname, "../data");
const historyFile = path.join(dataDir, "simulation-history.json");
const tmpFile = historyFile + ".tmp";

const MAX_HISTORY_RUNS = 50;

export interface HistoryEntry {
  runId: string;
  satelliteId?: string;
  scenario: string;
  seed: number;
  injectionTime: number;
  detectionThreshold: number;
  createdAt: string;
  completedAt: string | null;
  status: string;
  anomalyCount: number;
  evidenceCount: number;
  leadingHypothesis: string | null;
  operatorDecision: string | null;
  investigationStatus: string;
}

function ensureDataDir() {
  fs.mkdirSync(dataDir, { recursive: true });
}

export function readHistory(): HistoryEntry[] {
  try {
    const raw = fs.readFileSync(historyFile, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) => item && typeof item === "object" && typeof item.runId === "string",
    ) as HistoryEntry[];
  } catch {
    return [];
  }
}

function writeHistoryAtomic(entries: HistoryEntry[]) {
  ensureDataDir();
  const bounded = entries.slice(0, MAX_HISTORY_RUNS);
  const tmpFile = historyFile + ".tmp";
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(bounded, null, 2), "utf8");
    fs.renameSync(tmpFile, historyFile);
  } catch (error) {
    // Corrupt or partially written file: roll back by removing the temp file.
    if (fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
    throw error;
  }
}

export function recordCompletedRun(state: ClientSimulationState): void {
  const history = readHistory();
  if (history.some((item) => item.runId === state.runId)) return; // no duplicates
  const leading = state.hypotheses[0]?.label ?? null;
  const entry: HistoryEntry = {
    runId: state.runId,
    satelliteId: state.satelliteId,
    scenario: state.scenario,
    seed: state.seed,
    injectionTime: state.injectionTime,
    detectionThreshold: state.detectionThreshold,
    createdAt: state.createdAt,
    completedAt: state.completedAt,
    status: state.status,
    anomalyCount: state.anomalyEvents.length,
    evidenceCount: state.evidence.length,
    leadingHypothesis: leading,
    operatorDecision: state.operatorDecision,
    investigationStatus: state.investigationStatus,
  };
  writeHistoryAtomic([entry, ...history]);
}

export function listHistory(limit = 20): HistoryEntry[] {
  const history = readHistory();
  return history.slice(0, Math.max(1, Math.min(limit, MAX_HISTORY_RUNS)));
}

export function getHistoryRun(runId: string): ClientSimulationState | null {
  const history = readHistory();
  const entry = history.find((item) => item.runId === runId);
  if (!entry) return null;
  // Reconstruct a completed ClientSimulationState deterministically from stored inputs.
  const state = createSimulation({
    satelliteId: entry.satelliteId,
    scenario: entry.scenario as SimulationInput["scenario"],
    seed: entry.seed,
    injectionTime: entry.injectionTime,
    detectionThreshold: entry.detectionThreshold,
    runId: entry.runId,
    createdAt: entry.createdAt,
  });
  state.currentTick = state.durationTicks;
  state.status = "completed";
  state.completedAt = entry.completedAt;
  state.operatorDecision = entry.operatorDecision;
  state.investigationStatus = (entry.investigationStatus as typeof state.investigationStatus) ?? "DETECTED";
  return clientState(state);
}

export function compareHistoryRuns(leftRunId: string, rightRunId: string): SimulationComparison | null {
  const history = readHistory();
  const left = history.find((item) => item.runId === leftRunId);
  const right = history.find((item) => item.runId === rightRunId);
  if (!left || !right) return null;
  return compareSimulations(
    { scenario: left.scenario as SimulationInput["scenario"], seed: left.seed, injectionTime: left.injectionTime, detectionThreshold: left.detectionThreshold },
    { scenario: right.scenario as SimulationInput["scenario"], seed: right.seed, injectionTime: right.injectionTime, detectionThreshold: right.detectionThreshold },
  );
}
