import { describe, expect, it } from "vitest";
import { createBuildEnvironmentWorkflow, type BuildEnvironmentEffects } from "./buildEnvironmentWorkflow";
import type { BuildEnvironmentId, BuildEnvironmentSnapshot } from "./types";
import type { BuildEnvironmentSnapshotDraft } from "./buildEnvironmentHistory";

function snapshot(id: BuildEnvironmentId, overrides: Partial<BuildEnvironmentSnapshot> = {}): BuildEnvironmentSnapshot {
  return {
    id,
    label: id,
    status: "Ready",
    scopeKey: "scope",
    paths: [{
      label: "缓存",
      kind: id === "Xcode" ? "XcodeDerivedData" : "GradleCaches",
      path: `/tmp/${id}`,
      size: { status: "Ready", bytes: 10, human: "10 B", files: 1, directories: 1, skipped: 0, message: null },
    }],
    inventories: [],
    failures: [],
    problems: null,
    ...overrides,
  };
}

function harness(overrides: Partial<BuildEnvironmentEffects> = {}) {
  let enabled: BuildEnvironmentId[] = ["Xcode", "Gradle"];
  const saved: BuildEnvironmentSnapshotDraft[] = [];
  const scans: BuildEnvironmentId[] = [];
  const effects: BuildEnvironmentEffects = {
    readEnabled: () => enabled,
    writeEnabled: (next) => { enabled = next; },
    scan: async (id) => {
      scans.push(id);
      return { scanDurationMs: 12, environment: snapshot(id) };
    },
    saveSnapshot: async (draft) => {
      saved.push(draft);
      return { ...draft, id: `saved-${saved.length}`, capturedAt: 1 };
    },
    ...overrides,
  };
  return { workflow: createBuildEnvironmentWorkflow(effects), saved, scans, getEnabled: () => enabled };
}

describe("build environment workflow", () => {
  it("installs a snapshot, records the scan and archives it", async () => {
    const { workflow, saved, scans } = harness();
    await workflow.refresh("Xcode");

    const view = workflow.read();
    expect(scans).toEqual(["Xcode"]);
    expect(view.snapshots.Xcode?.status).toBe("Ready");
    expect(view.scanStates.Xcode).toMatchObject({ phase: "idle", scanDurationMs: 12, lastReadFailed: false });
    expect(view.historyRevision).toBe(1);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ buildEnvironmentId: "Xcode", complete: true });
  });

  it("does not scan a disabled environment and persists toggles", async () => {
    const { workflow, scans, getEnabled } = harness();
    workflow.setEnabled("Xcode", false);
    await workflow.refresh("Xcode");

    expect(getEnabled()).toEqual(["Gradle"]);
    expect(scans).toEqual([]);
    expect(workflow.read().enabled).toEqual(["Gradle"]);
  });

  it("archives a failed scan with an honest failed state", async () => {
    const { workflow, saved } = harness({
      scan: async () => { throw new Error("scan exploded"); },
    });
    await workflow.refresh("Gradle");

    expect(workflow.read().scanStates.Gradle).toMatchObject({
      phase: "idle",
      lastReadFailed: true,
      error: "scan exploded",
    });
    expect(saved[0]).toMatchObject({ buildEnvironmentId: "Gradle", status: "Failed", complete: false });
  });

  it("scans all enabled environments independently", async () => {
    const { workflow, scans } = harness();
    await workflow.refreshEnabled();

    expect(scans.sort()).toEqual(["Gradle", "Xcode"]);
    expect(workflow.read().scanningAll).toBe(false);
    expect(workflow.read().historyRevision).toBe(2);
  });
});
