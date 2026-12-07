import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { buildEnvironmentOrder } from "../constants";
import type { BuildEnvironmentHistory } from "../buildEnvironmentHistory";
import type { BuildEnvironmentId } from "../types";
import { errorToString } from "../utils/format";

export function useBuildEnvironmentHistory(
  active: boolean,
  environments: BuildEnvironmentId[],
  revision: number,
) {
  const available = environments.length ? buildEnvironmentOrder.filter((id) => environments.includes(id)) : [];
  const [environment, setEnvironment] = useState<BuildEnvironmentId>(available[0] ?? "Xcode");
  const [history, setHistory] = useState<BuildEnvironmentHistory | null>(null);
  const [historyDataEnvironment, setHistoryDataEnvironment] = useState<BuildEnvironmentId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  const attempt = useRef("");

  useEffect(() => {
    if (available.length && !available.includes(environment)) setEnvironment(available[0]);
  }, [available, environment]);

  const refresh = useCallback(async () => {
    if (!available.includes(environment)) return;
    const current = ++sequence.current;
    setBusy(true);
    setError(null);
    try {
      const next = await invoke<BuildEnvironmentHistory>("list_build_environment_history", {
        id: environment,
      });
      if (current === sequence.current) {
        setHistory(next);
        setHistoryDataEnvironment(environment);
      }
    } catch (cause) {
      if (current === sequence.current) setError(errorToString(cause));
    } finally {
      if (current === sequence.current) setBusy(false);
    }
  }, [available.join(","), environment]);

  useEffect(() => {
    const key = `${environment}:${revision}:${available.join(",")}`;
    if (!active || attempt.current === key) return;
    attempt.current = key;
    void refresh();
  }, [active, environment, revision, available.join(","), refresh]);

  useEffect(() => () => { sequence.current += 1; attempt.current = ""; }, []);

  return {
    available,
    environment,
    setEnvironment,
    history: historyDataEnvironment === environment ? history : null,
    busy,
    error,
    refresh,
  };
}

export type BuildEnvironmentHistoryState = ReturnType<typeof useBuildEnvironmentHistory>;
