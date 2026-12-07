import { buildEnvironmentOrder } from "./constants";
import type { BuildEnvironmentId } from "./types";

export const enabledBuildEnvironmentsStorageKey = "package-manager.enabledBuildEnvironments";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function normalizeEnabledBuildEnvironments(value: unknown): BuildEnvironmentId[] {
  if (!Array.isArray(value)) return [...buildEnvironmentOrder];
  const requested = new Set(value.filter(isBuildEnvironmentId));
  return buildEnvironmentOrder.filter((id) => requested.has(id));
}

export function parseEnabledBuildEnvironments(rawValue: string | null): BuildEnvironmentId[] {
  if (!rawValue) return [...buildEnvironmentOrder];
  try {
    return normalizeEnabledBuildEnvironments(JSON.parse(rawValue));
  } catch {
    return [...buildEnvironmentOrder];
  }
}

export function readEnabledBuildEnvironments(storage = browserStorage()): BuildEnvironmentId[] {
  if (!storage) return [...buildEnvironmentOrder];
  try {
    return parseEnabledBuildEnvironments(storage.getItem(enabledBuildEnvironmentsStorageKey));
  } catch {
    return [...buildEnvironmentOrder];
  }
}

export function writeEnabledBuildEnvironments(
  environments: BuildEnvironmentId[],
  storage = browserStorage(),
) {
  if (!storage) return;
  try {
    storage.setItem(
      enabledBuildEnvironmentsStorageKey,
      JSON.stringify(normalizeEnabledBuildEnvironments(environments)),
    );
  } catch {
    // Best-effort local preference; scanning still works with defaults.
  }
}

function isBuildEnvironmentId(value: unknown): value is BuildEnvironmentId {
  return typeof value === "string" && buildEnvironmentOrder.includes(value as BuildEnvironmentId);
}

function browserStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  return window.localStorage;
}
