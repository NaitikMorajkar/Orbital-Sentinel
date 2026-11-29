import { useCallback, useEffect, useState } from "react";
import type { ClientSimulationState, ScenarioId, SimulationComparison, SimulationInput } from "@shared/simulation";

export type SimulationAction = "pause" | "resume" | "reset";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  if (!response.ok) throw new Error(await response.text());
  return response.json() as Promise<T>;
}

export function useSimulation() {
  const [state, setState] = useState<ClientSimulationState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<SimulationComparison | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await request<ClientSimulationState>("/api/simulation/state");
      setState(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation API unavailable");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!state || state.status !== "running") return;
    const timer = window.setInterval(() => void refresh(), 520);
    return () => window.clearInterval(timer);
  }, [state?.status, refresh]);

  const start = useCallback(async (input: { satelliteId?: string; scenario?: ScenarioId; injectionTime?: number; detectionThreshold?: number; speed?: number; seed?: number } = {}) => {
    const next = await request<ClientSimulationState>("/api/simulation/start", { method: "POST", body: JSON.stringify(input) });
    setState(next);
    return next;
  }, []);

  const control = useCallback(async (action: SimulationAction, speed?: number) => {
    const next = await request<ClientSimulationState>("/api/simulation/control", { method: "POST", body: JSON.stringify({ action, speed }) });
    setState(next);
    return next;
  }, []);

  const replay = useCallback(async () => {
    const next = await request<ClientSimulationState>("/api/simulation/replay", { method: "POST" });
    setState(next);
    return next;
  }, []);

  const compare = useCallback(async (left: SimulationInput, right: SimulationInput) => {
    const next = await request<SimulationComparison>("/api/simulation/compare", { method: "POST", body: JSON.stringify({ left, right }) });
    setComparison(next);
    return next;
  }, []);

  const review = useCallback(async (status: "DETECTED" | "CORRELATING" | "REVIEWED", decision?: string) => {
    const next = await request<ClientSimulationState>("/api/simulation/review", { method: "POST", body: JSON.stringify({ status, decision }) });
    setState(next);
    return next;
  }, []);

  return { state, loading, error, comparison, refresh, start, control, replay, compare, review };
}
