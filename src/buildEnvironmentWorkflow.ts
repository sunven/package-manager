import {
  buildEnvironmentSnapshotDraft,
  type ArchivedBuildEnvironmentSnapshot,
  type BuildEnvironmentSnapshotDraft,
} from "./buildEnvironmentHistory";
import { buildEnvironmentOrder } from "./constants";
import { buildEnvironmentObservationFacts, recordObservationFacts } from "./observationFacts";
import { buildEnvironmentObservationId } from "./observationItems";
import type {
  BuildEnvironmentId,
  BuildEnvironmentScanProgress,
  BuildEnvironmentScanSnapshot,
  BuildEnvironmentSnapshot,
} from "./types";
import { errorToString } from "./utils/format";

export interface BuildEnvironmentScanState {
  phase: "idle" | "reading" | "measuring";
  scannedAt: number | null;
  error: string | null;
  lastReadFailed: boolean;
  completed: number;
  total: number;
  scanDurationMs: number | null;
}

export interface BuildEnvironmentView {
  enabled: BuildEnvironmentId[];
  snapshots: Partial<Record<BuildEnvironmentId, BuildEnvironmentSnapshot>>;
  scanStates: Partial<Record<BuildEnvironmentId, BuildEnvironmentScanState>>;
  scanning: Set<BuildEnvironmentId>;
  scanningAll: boolean;
  historyRevision: number;
  historyWarning: string | null;
}

export interface BuildEnvironmentEffects {
  readEnabled(): BuildEnvironmentId[];
  writeEnabled(environments: BuildEnvironmentId[]): void;
  scan(
    id: BuildEnvironmentId,
    onProgress: (progress: BuildEnvironmentScanProgress) => void,
  ): Promise<BuildEnvironmentScanSnapshot>;
  saveSnapshot?: (draft: BuildEnvironmentSnapshotDraft) => Promise<ArchivedBuildEnvironmentSnapshot>;
}

const idleState = (): BuildEnvironmentScanState => ({
  phase: "idle",
  scannedAt: null,
  error: null,
  lastReadFailed: false,
  completed: 0,
  total: 0,
  scanDurationMs: null,
});

export function createBuildEnvironmentWorkflow(effects: BuildEnvironmentEffects) {
  const listeners = new Set<() => void>();
  const warnings: Partial<Record<BuildEnvironmentId, string>> = {};
  let view: BuildEnvironmentView = {
    enabled: [...effects.readEnabled()],
    snapshots: {},
    scanStates: {},
    scanning: new Set(),
    scanningAll: false,
    historyRevision: 0,
    historyWarning: null,
  };

  function publish(patch: Partial<BuildEnvironmentView>) {
    view = { ...view, ...patch };
    listeners.forEach((listener) => listener());
  }

  function setScanState(id: BuildEnvironmentId, patch: Partial<BuildEnvironmentScanState>) {
    publish({
      scanStates: {
        ...view.scanStates,
        [id]: { ...idleState(), ...view.scanStates[id], ...patch },
      },
    });
  }

  function setHistoryWarning(id: BuildEnvironmentId, message: string | null) {
    if (message) warnings[id] = message;
    else delete warnings[id];
    publish({ historyWarning: Object.values(warnings).join("\n") || null });
  }

  function installSnapshot(id: BuildEnvironmentId, snapshot: BuildEnvironmentSnapshot) {
    publish({ snapshots: { ...view.snapshots, [id]: snapshot } });
  }

  async function archive(draft: BuildEnvironmentSnapshotDraft) {
    if (!effects.saveSnapshot) return;
    try {
      await effects.saveSnapshot(draft);
      setHistoryWarning(draft.buildEnvironmentId, null);
      publish({ historyRevision: view.historyRevision + 1 });
    } catch (error) {
      setHistoryWarning(
        draft.buildEnvironmentId,
        `${draft.buildEnvironmentId} 历史未保存：${errorToString(error)}。本次观察仍保留。`,
      );
    }
  }

  async function scan(id: BuildEnvironmentId) {
    if (!view.enabled.includes(id) || view.scanning.has(id)) return;
    const scanning = new Set(view.scanning).add(id);
    publish({ scanning });
    setScanState(id, { phase: "reading", error: null, lastReadFailed: false, completed: 0, total: 0 });
    let snapshot: BuildEnvironmentSnapshot | undefined;
    let message: string | null = null;
    let failed = false;
    let scannedAt: number | null = null;
    try {
      const result = await effects.scan(id, (progress) => {
        if (progress.phase === "reading") {
          setScanState(id, { phase: "reading" });
        } else {
          setScanState(id, {
            phase: "measuring",
            completed: progress.completed,
            total: progress.total,
          });
        }
      });
      snapshot = result.environment;
      installSnapshot(id, snapshot);
      failed = snapshot.status === "Failed";
      message = snapshot.problems;
      scannedAt = failed ? null : Date.now();
      setScanState(id, {
        phase: "idle",
        scannedAt,
        error: message,
        lastReadFailed: failed,
        completed: 0,
        total: 0,
        scanDurationMs: result.scanDurationMs,
      });
      recordObservationFacts(
        buildEnvironmentObservationId(id),
        buildEnvironmentObservationFacts(snapshot, {
          phase: "reading",
          scannedAt,
          error: message,
          lastReadFailed: failed,
        }),
      );
      await archive(buildEnvironmentSnapshotDraft(snapshot, message));
    } catch (error) {
      const failureMessage = errorToString(error);
      failed = true;
      message = failureMessage;
      setScanState(id, {
        phase: "idle",
        error: failureMessage,
        lastReadFailed: true,
        completed: 0,
        total: 0,
      });
      recordObservationFacts(
        buildEnvironmentObservationId(id),
        buildEnvironmentObservationFacts(undefined, {
          phase: "reading",
          scannedAt: null,
          error: failureMessage,
          lastReadFailed: true,
        }),
      );
      await archive({
        buildEnvironmentId: id,
        status: "Failed",
        scopeKey: null,
        complete: false,
        paths: [],
        inventories: [],
        message: failureMessage,
      });
    } finally {
      const nextScanning = new Set(view.scanning);
      nextScanning.delete(id);
      publish({ scanning: nextScanning });
      if (view.scanStates[id]?.phase !== "idle") setScanState(id, { phase: "idle" });
    }
  }

  function refresh(id: BuildEnvironmentId) {
    return scan(id);
  }

  async function refreshEnabled() {
    if (view.scanningAll) return;
    publish({ scanningAll: true });
    try {
      await Promise.allSettled(view.enabled.map(scan));
    } finally {
      publish({ scanningAll: false });
    }
  }

  function setEnabled(id: BuildEnvironmentId, enabled: boolean) {
    const enabledSet = new Set(view.enabled);
    if (enabled) enabledSet.add(id);
    else enabledSet.delete(id);
    const next = buildEnvironmentOrder.filter((candidate) => enabledSet.has(candidate));
    effects.writeEnabled(next);
    publish({ enabled: next });
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read: () => view,
    refresh,
    refreshEnabled,
    setEnabled,
  };
}

export type BuildEnvironmentWorkflow = ReturnType<typeof createBuildEnvironmentWorkflow>;
