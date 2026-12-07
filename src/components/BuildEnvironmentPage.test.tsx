// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BuildEnvironmentPage } from "./BuildEnvironmentPage";
import type { BuildEnvironmentsState } from "../hooks/useBuildEnvironments";
import type { ObservationCoverageItem } from "../observationCoverage";
import type { BuildEnvironmentSnapshot } from "../types";

const coverageItem: ObservationCoverageItem = {
  id: "buildEnvironment:xcode",
  group: "buildEnvironments",
  label: "Xcode",
  status: "observed",
  completeness: "complete",
  note: null,
  lastSuccessAt: 1,
  lastSuccessScopeLabel: null,
  lastAttemptAt: 1,
  lastAttemptOutcome: "succeeded",
  lastAttemptReason: null,
  invalidatedAt: null,
  invalidatedReason: null,
  currentScopeLabel: null,
  scopeChanged: false,
  attention: false,
  actions: { view: true, refresh: true, adjustScope: true },
};

function snapshot(overrides: Partial<BuildEnvironmentSnapshot> = {}): BuildEnvironmentSnapshot {
  return {
    id: "Xcode",
    label: "Xcode",
    status: "Ready",
    scopeKey: "scope",
    paths: [
      {
        label: "DerivedData",
        kind: "XcodeDerivedData",
        path: "/Users/me/Library/Developer/Xcode/DerivedData",
        size: { status: "Ready", bytes: 1024, human: "1.0 KiB", files: 2, directories: 1, skipped: 0, message: null },
      },
      {
        label: "iOS DeviceSupport",
        kind: "XcodeDeviceSupport",
        path: "/Users/me/Library/Developer/Xcode/iOS DeviceSupport",
        size: { status: "Missing", bytes: null, human: null, files: 0, directories: 0, skipped: 0, message: "Path does not exist" },
      },
    ],
    inventories: [{
      id: "derivedData",
      label: "DerivedData",
      path: "/Users/me/Library/Developer/Xcode/DerivedData",
      entries: [{
        name: "App-abcd",
        path: "/Users/me/Library/Developer/Xcode/DerivedData/App-abcd",
        size: { status: "Ready", bytes: 1024, human: "1.0 KiB", files: 2, directories: 1, skipped: 0, message: null },
        detail: "目录",
      }],
      partial: false,
      message: null,
    }],
    failures: [],
    problems: null,
    ...overrides,
  };
}

function state(overrides: Partial<BuildEnvironmentsState> = {}): BuildEnvironmentsState {
  return {
    workflow: {} as BuildEnvironmentsState["workflow"],
    enabled: ["Xcode", "Gradle"],
    snapshots: { Xcode: snapshot() },
    scanStates: {},
    scanning: new Set(),
    scanningAll: false,
    historyRevision: 0,
    historyWarning: null,
    selected: "Xcode",
    selectedSnapshot: snapshot(),
    selectedState: undefined,
    select: vi.fn(),
    setEnabled: vi.fn(),
    refresh: vi.fn(),
    refreshEnabled: vi.fn(),
    scanMeta: "扫描耗时 12 毫秒",
    ...overrides,
  };
}

describe("BuildEnvironmentPage", () => {
  afterEach(cleanup);

  it("renders path sizes, missing paths and inventory entries", () => {
    render(
      <BuildEnvironmentPage
        coverageItems={{ Xcode: coverageItem }}
        homeDirectory="/Users/me"
        onCopyPath={vi.fn()}
        onOpenPath={vi.fn()}
        state={state()}
      />,
    );

    expect(screen.getAllByText("DerivedData").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1.0 KiB").length).toBeGreaterThan(0);
    expect(screen.getByText("不存在")).toBeTruthy();
    expect(screen.getByText("App-abcd")).toBeTruthy();
    expect(screen.getByText("扫描耗时 12 毫秒")).toBeTruthy();
  });

  it("refreshes the selected environment and explains an empty page", async () => {
    const refresh = vi.fn();
    const { rerender } = render(
      <BuildEnvironmentPage
        coverageItems={{ Xcode: coverageItem }}
        homeDirectory={null}
        onCopyPath={vi.fn()}
        onOpenPath={vi.fn()}
        state={state({ refresh })}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "刷新当前构建环境" }));
    expect(refresh).toHaveBeenCalledTimes(1);

    rerender(
      <BuildEnvironmentPage
        coverageItems={{}}
        homeDirectory={null}
        onCopyPath={vi.fn()}
        onOpenPath={vi.fn()}
        state={state({ enabled: [], snapshots: {}, selectedSnapshot: null })}
      />,
    );
    expect(screen.getByText("尚未启用任何构建环境。请在设置中启用 Xcode 或 Gradle。")).toBeTruthy();
  });
});
