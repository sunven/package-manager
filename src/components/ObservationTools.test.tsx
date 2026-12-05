// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EnvironmentPanel } from "./ObservationTools";
import type { ObservationToolsState } from "../hooks/useObservationTools";

afterEach(cleanup);

function state(): ObservationToolsState {
  return { environment: null, environmentBusy: false, environmentError: null, refreshEnvironment: vi.fn(), history: null, historyBusy: false, historyError: null, refreshHistory: vi.fn(), historyManager: "Npm", setHistoryManager: vi.fn() };
}

describe("observation panels", () => {
  it("shows PATH aliases, unreadable candidates and the manager navigation", async () => {
    const onCopy = vi.fn(), onOpenManager = vi.fn();
    const current = state();
    current.environment = { capturedAt: 1, pathEntries: [], commands: [{ program: "node", managers: ["Npm"], selectedPath: "/a/node", status: "aliases", candidates: [{ pathIndex: 0, path: "/a/node", target: "/real/node", status: "executable", message: null }, { pathIndex: 1, path: "/b/node", target: null, status: "unreadable", message: "permission denied" }] }] };
    render(<EnvironmentPanel state={current} enabledManagers={["Npm"]} managerSnapshots={{}} scanStates={{}} ledgerRecords={{}} onCopy={onCopy} onOpenManager={onOpenManager} />);
    expect(screen.getByText("多个路径指向同一文件")).toBeTruthy();
    await userEvent.click(screen.getByText("node"));
    expect(screen.getByText("permission denied")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "查看 npm" }));
    expect(onOpenManager).toHaveBeenCalledWith("Npm");
  });
});
