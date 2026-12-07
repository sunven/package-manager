import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createBuildEnvironmentTauriEffects } from "../buildEnvironmentTauriEffects";
import { createBuildEnvironmentWorkflow } from "../buildEnvironmentWorkflow";
import { buildEnvironmentLabels } from "../constants";
import type { BuildEnvironmentId } from "../types";

export function useBuildEnvironments(active: boolean) {
  const [workflow] = useState(() => createBuildEnvironmentWorkflow(createBuildEnvironmentTauriEffects()));
  const view = useSyncExternalStore(workflow.subscribe, workflow.read);
  const [selected, setSelectedState] = useState<BuildEnvironmentId>(
    () => workflow.read().enabled[0] ?? "Xcode",
  );
  const attempted = useRef(new Set<BuildEnvironmentId>());
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  useEffect(() => {
    if (!view.enabled.includes(selected) && view.enabled.length > 0) {
      setSelectedState(view.enabled[0]);
    }
  }, [selected, view.enabled]);

  useEffect(() => {
    if (!active) return;
    const target = view.enabled.includes(selectedRef.current)
      ? selectedRef.current
      : view.enabled[0];
    if (!target || view.snapshots[target] || view.scanning.has(target) || attempted.current.has(target)) {
      return;
    }
    attempted.current.add(target);
    void workflow.refresh(target);
  }, [active, view.enabled, view.snapshots, view.scanning, workflow]);

  const select = useCallback(
    (id: BuildEnvironmentId) => {
      if (!workflow.read().enabled.includes(id)) return;
      setSelectedState(id);
      const current = workflow.read();
      if (!current.snapshots[id] && !current.scanning.has(id)) void workflow.refresh(id);
    },
    [workflow],
  );

  const setEnabled = useCallback(
    (id: BuildEnvironmentId, enabled: boolean) => {
      workflow.setEnabled(id, enabled);
      const next = workflow.read().enabled;
      if (!next.includes(selectedRef.current)) {
        setSelectedState(next[0] ?? id);
      }
    },
    [workflow],
  );

  const scanMeta = useMemo(() => {
    const state = view.scanStates[selected];
    if (!state) return "";
    if (state.phase === "reading") return `正在读取 ${buildEnvironmentLabels[selected]}...`;
    if (state.phase === "measuring") {
      return `正在测量 ${state.completed}/${state.total} 项...`;
    }
    const parts: string[] = [];
    if (state.scanDurationMs !== null) parts.push(`扫描耗时 ${state.scanDurationMs} 毫秒`);
    if (state.error) parts.push(state.error);
    return parts.join(" · ");
  }, [selected, view.scanStates]);

  return {
    workflow,
    enabled: view.enabled,
    snapshots: view.snapshots,
    scanStates: view.scanStates,
    scanning: view.scanning,
    scanningAll: view.scanningAll,
    historyRevision: view.historyRevision,
    historyWarning: view.historyWarning,
    selected,
    selectedSnapshot: view.snapshots[selected] ?? null,
    selectedState: view.scanStates[selected],
    select,
    setEnabled,
    refresh: () => workflow.refresh(selected),
    refreshEnabled: () => workflow.refreshEnabled(),
    scanMeta,
  };
}

export type BuildEnvironmentsState = ReturnType<typeof useBuildEnvironments>;
