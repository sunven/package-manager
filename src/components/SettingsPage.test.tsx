// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppUpdateView } from "../appUpdateWorkflow";
import { managerOrder } from "../constants";
import { SettingsPage } from "./SettingsPage";

const adapter = vi.hoisted(() => ({
  draggable: vi.fn((_args: unknown) => () => {}),
  dropTargetForElements: vi.fn((_args: unknown) => () => {}),
}));

vi.mock("@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter", () => adapter);
vi.mock("@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/attach-closest-edge", () => ({
  attachClosestEdge: (data: Record<string, unknown>) => ({ ...data, edge: "right" }),
}));
vi.mock("@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/extract-closest-edge", () => ({
  extractClosestEdge: (data: Record<string, unknown>) => data.edge ?? null,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const noop = () => {};

const updateView: AppUpdateView = {
  phase: "idle",
  devMode: false,
  currentVersion: "0.1.0",
  availableVersion: null,
  notes: null,
  progress: null,
  error: null,
  dismissedVersion: null,
  promptVersion: null,
};

function renderSettings(overrides: Partial<Parameters<typeof SettingsPage>[0]> = {}) {
  return render(
    <SettingsPage
      appUpdate={{ view: updateView, onCheck: noop, onDownload: noop, onSkip: noop }}
      enabledManagers={["Npm", "Pnpm"]}
      managerOrder={managerOrder}
      managerSnapshots={{}}
      onReorderManagers={noop}
      onSetManagerEnabled={noop}
      onSortManagers={noop}
      scanningManagers={new Set()}
      {...overrides}
    />,
  );
}

type DropTargetConfig = {
  canDrop: (args: { source: { data: { managerId: string } } }) => boolean;
  getData: (args: unknown) => Record<string, unknown>;
  onDrop: (args: {
    source: { data: { managerId: string } };
    self: { data: { managerId: string; edge: "left" | "right" } };
  }) => void;
};

function dropTarget(managerId: string) {
  const configs = adapter.dropTargetForElements.mock.calls.map(([config]) => config as DropTargetConfig);
  const target = configs.find((config) => config.getData({})?.managerId === managerId);
  if (!target) throw new Error(`missing drop target ${managerId}`);
  return target;
}

describe("SettingsPage", () => {
  it("shows enabled package manager settings and locks the final enabled manager", () => {
    renderSettings({ enabledManagers: ["Pnpm"] });

    expect(screen.getByText("包管理器")).toBeTruthy();
    expect(screen.getByText("已启用 1 / 14")).toBeTruthy();
    expect(screen.getByText("pnpm")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "启用 pnpm" }).hasAttribute("disabled")).toBe(true);
  });

  it("shows the app update section with the current version", () => {
    renderSettings({ enabledManagers: ["Npm"] });

    expect(screen.getByText("软件更新")).toBeTruthy();
    expect(screen.getByText("当前版本 v0.1.0")).toBeTruthy();
  });

  it("enables all managers and sorts the list by name", () => {
    const onSetManagerEnabled = vi.fn();
    const onSortManagers = vi.fn();
    renderSettings({ onSetManagerEnabled, onSortManagers });

    fireEvent.click(screen.getByRole("button", { name: "全部启用" }));
    expect(onSetManagerEnabled).toHaveBeenCalledTimes(managerOrder.length - 2);
    expect(onSetManagerEnabled).toHaveBeenCalledWith("Homebrew", true);

    fireEvent.click(screen.getByRole("button", { name: "按名称排序" }));
    expect(onSortManagers).toHaveBeenCalledTimes(1);
  });

  it("toggles a manager from its switch", () => {
    const onSetManagerEnabled = vi.fn();
    renderSettings({ onSetManagerEnabled });

    fireEvent.click(screen.getByRole("switch", { name: "启用 Homebrew" }));
    expect(onSetManagerEnabled).toHaveBeenCalledWith("Homebrew", true);
  });

  it("disables select all when every manager is enabled", () => {
    renderSettings({ enabledManagers: managerOrder });

    expect(screen.getByRole("button", { name: "全部启用" }).hasAttribute("disabled")).toBe(true);
  });

  it("reorders managers when a card is dropped onto another", () => {
    const onReorderManagers = vi.fn();
    renderSettings({ onReorderManagers });
    const target = dropTarget("Pnpm");

    expect(target.canDrop({ source: { data: { managerId: "Npm" } } })).toBe(true);
    expect(target.canDrop({ source: { data: { managerId: "Pnpm" } } })).toBe(false);

    act(() => {
      target.onDrop({
        source: { data: { managerId: "Npm" } },
        self: { data: { managerId: "Pnpm", edge: "right" } },
      });
    });
    expect(onReorderManagers).toHaveBeenLastCalledWith("Npm", "Pnpm", true);

    // Forward drop on the near edge would keep the current order, so it moves after.
    act(() => {
      target.onDrop({
        source: { data: { managerId: "Npm" } },
        self: { data: { managerId: "Pnpm", edge: "left" } },
      });
    });
    expect(onReorderManagers).toHaveBeenLastCalledWith("Npm", "Pnpm", true);

    // Backward drop on the near edge moves before.
    act(() => {
      target.onDrop({
        source: { data: { managerId: "Yarn" } },
        self: { data: { managerId: "Pnpm", edge: "right" } },
      });
    });
    expect(onReorderManagers).toHaveBeenLastCalledWith("Yarn", "Pnpm", false);
  });
});
