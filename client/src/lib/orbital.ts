import { useEffect, useState } from "react";
import type { OrbitalDataResponse } from "@shared/orbital";

export type ClientOrbitalState =
  | { status: "loading"; data: null; error: null }
  | { status: "available" | "stale"; data: OrbitalDataResponse; error: null }
  | { status: "error" | "unavailable"; data: OrbitalDataResponse | null; error: string };

export function useOrbitalData(noradId: string): ClientOrbitalState {
  const [state, setState] = useState<ClientOrbitalState>({ status: "loading", data: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    if (!noradId) {
      setState({ status: "unavailable", data: null, error: "No satellite selected" });
      return () => controller.abort();
    }
    setState({ status: "loading", data: null, error: null });
    fetch(`/api/orbital-data/${encodeURIComponent(noradId)}`, { signal: controller.signal })
      .then(async (response) => {
        const body = await response.json() as OrbitalDataResponse & { error?: string };
        if (!response.ok || body.status === "unavailable") throw new Error(body.message ?? body.error ?? "Public orbital data unavailable");
        return body;
      })
      .then((data) => setState({ status: data.status === "stale" ? "stale" : "available", data, error: null }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({ status: "error", data: null, error: error instanceof Error ? error.message : "Orbital data request failed" });
      });
    return () => controller.abort();
  }, [noradId]);

  return state;
}
