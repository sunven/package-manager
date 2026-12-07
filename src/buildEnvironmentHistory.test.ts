import { describe, expect, it } from "vitest";
import {
  buildEnvironmentSnapshotDraft,
  compareBuildEnvironmentSnapshots,
  type ArchivedBuildEnvironmentSnapshot,
} from "./buildEnvironmentHistory";
import type { BuildEnvironmentSnapshot } from "./types";

function snapshot(overrides: Partial<BuildEnvironmentSnapshot> = {}): BuildEnvironmentSnapshot {
  return {
    id: "Xcode",
    label: "Xcode",
    status: "Ready",
    scopeKey: "scope",
    paths: [{
      label: "DerivedData",
      kind: "XcodeDerivedData",
      path: "/Users/me/Library/Developer/Xcode/DerivedData",
      size: { status: "Ready", bytes: 100, human: "100 B", files: 1, directories: 1, skipped: 0, message: null },
    }],
    inventories: [{
      id: "derivedData",
      label: "DerivedData",
      path: "/Users/me/Library/Developer/Xcode/DerivedData",
      entries: [
        {
          name: "App",
          path: "/Users/me/Library/Developer/Xcode/DerivedData/App",
          size: { status: "Ready", bytes: 100, human: "100 B", files: 1, directories: 1, skipped: 0, message: null },
          detail: "目录",
        },
      ],
      partial: false,
      message: null,
    }],
    failures: [],
    problems: null,
    ...overrides,
  };
}

function archived(
  overrides: Partial<ArchivedBuildEnvironmentSnapshot> = {},
): ArchivedBuildEnvironmentSnapshot {
  return {
    id: "snapshot",
    capturedAt: 1,
    buildEnvironmentId: "Xcode",
    status: "Ready",
    scopeKey: "scope",
    complete: true,
    paths: [{
      kind: "XcodeDerivedData",
      label: "DerivedData",
      path: "/Users/me/Library/Developer/Xcode/DerivedData",
      bytes: 100,
      complete: true,
    }],
    inventories: [{ id: "derivedData", label: "DerivedData", entryCount: 1, bytes: 100, complete: true }],
    message: null,
    ...overrides,
  };
}

describe("build environment history", () => {
  it("archives complete path and inventory summaries without treating missing paths as partial", () => {
    const draft = buildEnvironmentSnapshotDraft(snapshot(), null);
    expect(draft.complete).toBe(true);
    expect(draft.paths).toEqual([{
      kind: "XcodeDerivedData",
      label: "DerivedData",
      path: "/Users/me/Library/Developer/Xcode/DerivedData",
      bytes: 100,
      complete: true,
    }]);
    expect(draft.inventories[0]).toMatchObject({ entryCount: 1, bytes: 100, complete: true });

    const missingOptional = buildEnvironmentSnapshotDraft(snapshot({
      paths: [{
        label: "iOS DeviceSupport",
        kind: "XcodeDeviceSupport",
        path: "/Users/me/Library/Developer/Xcode/iOS DeviceSupport",
        size: { status: "Missing", bytes: null, human: null, files: 0, directories: 0, skipped: 0, message: "Path does not exist" },
      }],
      inventories: [],
    }), null);
    expect(missingOptional.complete).toBe(true);
  });

  it("computes path and inventory deltas only for the same complete source", () => {
    const before = archived();
    const after = archived({
      paths: [{
        kind: "XcodeDerivedData",
        label: "DerivedData",
        path: "/Users/me/Library/Developer/Xcode/DerivedData",
        bytes: 40,
        complete: true,
      }],
      inventories: [{ id: "derivedData", label: "DerivedData", entryCount: 2, bytes: 40, complete: true }],
    });
    const diff = compareBuildEnvironmentSnapshots(before, after);
    expect(diff.issue).toBeNull();
    expect(diff.paths[0]).toMatchObject({ before: 100, after: 40, delta: -60 });
    expect(diff.inventories[0]).toMatchObject({ beforeCount: 1, afterCount: 2, bytesDelta: -60 });
  });

  it("refuses to compare different sources or incomplete observations", () => {
    const before = archived();
    const differentSource = compareBuildEnvironmentSnapshots(before, archived({ scopeKey: "other" }));
    expect(differentSource.issue).toContain("来源不同");
    expect(differentSource.paths[0].delta).toBeNull();

    const incomplete = compareBuildEnvironmentSnapshots(before, archived({ complete: false }));
    expect(incomplete.issue).toContain("不完整");
    expect(incomplete.inventories[0].bytesDelta).toBeNull();
  });
});
