import fs from "node:fs";
import path from "node:path";
import {
  clientState,
  createSimulation,
  type ClientSimulationState,
  type InvestigationStatus,
  type ScenarioId,
  type SimulationState,
} from "../../shared/simulation";
import { recordCompletedRun } from "./history";

const dataDir = path.resolve(import.meta.dirname, "../data");
const dataFile = path.join(dataDir, "simulation-runs.json");
let current: SimulationState | null = null;
let timer: NodeJS.Timeout | null = null;

function ensureDataDir() {
  fs.mkdirSync(dataDir, { recursive: true });
}

function loadLatest() {
  if (current) return current;
  try {
    const stored = JSON.parse(fs.readFileSync(dataFile, "utf8")) as SimulationState;
    current = stored;
  } catch {
    current = createSimulation({ scenario: "rf-interference", seed: 240117 });
  }
  return current;
}

function persist(state: SimulationState) {
  ensureDataDir();
  fs.writeFileSync(dataFile, JSON.stringify(state, null, 2));
}

function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}

function tick() {
  const state = loadLatest();
  if (state.status !== "running") return;
  state.currentTick = Math.min(state.durationTicks, state.currentTick + Math.max(1, Math.round(state.speed)));
  if (state.currentTick >= state.durationTicks) {
    state.status = "completed";
    state.completedAt = new Date().toISOString();
    stopTimer();
    // Record completed run to durable bounded history (non-blocking, non-fatal).
    try { recordCompletedRun(clientState(state)); } catch { /* history write failure must not crash the server */ }
  }
  persist(state);
}

function startTimer() {
  stopTimer();
  timer = setInterval(tick, 420);
}

export function getState(): ClientSimulationState {
  return clientState(loadLatest());
}

export function startSimulation(input: { satelliteId?: string; scenario?: ScenarioId; seed?: number; injectionTime?: number; detectionThreshold?: number; speed?: number }) {
  const state = createSimulation(input);
  state.status = "running";
  state.startedAt = new Date().toISOString();
  current = state;
  persist(state);
  startTimer();
  return clientState(state);
}

export function controlSimulation(action: "pause" | "resume" | "reset", input?: { speed?: number }) {
  const state = loadLatest();
  if (typeof input?.speed === "number") state.speed = Math.max(0.25, Math.min(4, input.speed));
  if (action === "pause" && state.status === "running") {
    state.status = "paused";
    stopTimer();
  } else if (action === "resume" && (state.status === "paused" || state.status === "idle")) {
    state.status = "running";
    state.startedAt ??= new Date().toISOString();
    startTimer();
  } else if (action === "reset") {
    stopTimer();
    current = createSimulation({ satelliteId: state.satelliteId, scenario: state.scenario, seed: state.seed, injectionTime: state.injectionTime, detectionThreshold: state.detectionThreshold, speed: state.speed, runId: state.runId, createdAt: state.createdAt });
    persist(current);
    return clientState(current);
  }
  persist(state);
  return clientState(state);
}

export function replaySimulation() {
  const state = loadLatest();
  return startSimulation({ satelliteId: state.satelliteId, scenario: state.scenario, seed: state.seed, injectionTime: state.injectionTime, detectionThreshold: state.detectionThreshold, speed: state.speed });
}

export function reviewSimulation(status: InvestigationStatus, decision: string | null) {
  const state = loadLatest();
  state.investigationStatus = status;
  state.operatorDecision = decision;
  persist(state);
  return clientState(state);
}

export function rawState() {
  return loadLatest();
}

export function shutdownSimulation() {
  stopTimer();
}
