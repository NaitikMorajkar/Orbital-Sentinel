import type { OrbitalSnapshot } from "../../shared/orbital";

const DEFAULT_MAX_SNAPSHOTS_PER_SATELLITE = 50;

/**
 * Bounded in-memory historical snapshot store per NORAD ID.
 * Deduplicates by (noradId, epoch) and enforces configurable retention limits.
 */
export class OrbitalHistoryStore {
  private readonly store = new Map<string, OrbitalSnapshot[]>();
  private readonly maxPerSatellite: number;

  constructor(maxPerSatellite: number = DEFAULT_MAX_SNAPSHOTS_PER_SATELLITE) {
    this.maxPerSatellite = Math.max(1, maxPerSatellite);
  }

  record(snapshot: OrbitalSnapshot): boolean {
    const list = this.store.get(snapshot.noradId) ?? [];
    if (list.some((item) => item.epoch === snapshot.epoch)) {
      return false;
    }
    const updated = [snapshot, ...list].slice(0, this.maxPerSatellite);
    this.store.set(snapshot.noradId, updated);
    return true;
  }

  getHistory(noradId: string, limit: number = 20): OrbitalSnapshot[] {
    const list = this.store.get(noradId.trim()) ?? [];
    return list.slice(0, Math.max(1, Math.min(limit, this.maxPerSatellite)));
  }

  getLatest(noradId: string): OrbitalSnapshot | null {
    const list = this.store.get(noradId.trim()) ?? [];
    return list[0] ?? null;
  }

  getPrevious(noradId: string, currentEpoch: string): OrbitalSnapshot | null {
    const list = this.store.get(noradId.trim()) ?? [];
    return list.find((item) => item.epoch !== currentEpoch) ?? null;
  }

  clear(noradId?: string) {
    if (noradId) this.store.delete(noradId.trim());
    else this.store.clear();
  }
}

export const orbitalHistoryStore = new OrbitalHistoryStore();
