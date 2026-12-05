import { managerOrder } from "./constants";
import type { ManagerId } from "./types";

export const enabledManagersStorageKey = "package-manager.enabledManagers";
export const managerOrderStorageKey = "package-manager.managerOrder";
export const fvmMigrationStorageKey = "package-manager.migratedFvm";
export const androidSdkMigrationStorageKey = "package-manager.migratedAndroidSdk";
export const corepackMigrationStorageKey = "package-manager.migratedCorepack";

type ManagerStorage = Pick<Storage, "getItem" | "setItem">;

export function normalizeEnabledManagers(value: unknown): ManagerId[] {
  if (!Array.isArray(value)) return [...managerOrder];

  const requested = new Set(value.filter(isManagerId));
  const enabledManagers = managerOrder.filter((managerId) => requested.has(managerId));

  return enabledManagers.length > 0 ? enabledManagers : [...managerOrder];
}

export function normalizeManagerOrder(value: unknown): ManagerId[] {
  const requested = [...new Set((Array.isArray(value) ? value : []).filter(isManagerId))];
  const placed = new Set(requested);
  return [...requested, ...managerOrder.filter((managerId) => !placed.has(managerId))];
}

export function readManagerOrder(storage = browserStorage()): ManagerId[] {
  if (!storage) return [...managerOrder];

  try {
    const rawValue = storage.getItem(managerOrderStorageKey);
    return rawValue ? normalizeManagerOrder(JSON.parse(rawValue)) : [...managerOrder];
  } catch {
    return [...managerOrder];
  }
}

export function writeManagerOrder(order: ManagerId[], storage = browserStorage()) {
  if (!storage) return;

  try {
    storage.setItem(managerOrderStorageKey, JSON.stringify(normalizeManagerOrder(order)));
  } catch {
    // Best-effort local preference; scanning still works with defaults.
  }
}

export function parseEnabledManagers(rawValue: string | null): ManagerId[] {
  if (!rawValue) return [...managerOrder];

  try {
    return normalizeEnabledManagers(JSON.parse(rawValue));
  } catch {
    return [...managerOrder];
  }
}

export function readEnabledManagers(storage = browserStorage()): ManagerId[] {
  if (!storage) return [...managerOrder];

  try {
    const order = readManagerOrder(storage);
    const rawValue = storage.getItem(enabledManagersStorageKey);
    const enabled = new Set(parseEnabledManagers(rawValue));
    if (!rawValue) return order.filter((managerId) => enabled.has(managerId));

    // Managers added after a preference was saved are enabled once, then the
    // explicit choice is never touched again (including a later disable).
    let changed = false;
    for (const [key, managerId] of [
      [fvmMigrationStorageKey, "Fvm"],
      [androidSdkMigrationStorageKey, "AndroidSdk"],
      [corepackMigrationStorageKey, "Corepack"],
    ] as const) {
      if (!enabled.has(managerId) && !migrationDone(storage, key)) {
        enabled.add(managerId);
        changed = true;
      }
      markMigrated(storage, key);
    }
    if (changed) writeEnabledManagers([...enabled], storage);
    return order.filter((managerId) => enabled.has(managerId));
  } catch {
    return [...managerOrder];
  }
}

export function writeEnabledManagers(enabledManagers: ManagerId[], storage = browserStorage()) {
  if (!storage) return;

  try {
    storage.setItem(enabledManagersStorageKey, JSON.stringify(normalizeEnabledManagers(enabledManagers)));
  } catch {
    // Best-effort local preference; scanning still works with defaults.
  }
}

function isManagerId(value: unknown): value is ManagerId {
  return typeof value === "string" && managerOrder.includes(value as ManagerId);
}

function migrationDone(storage: ManagerStorage, key: string): boolean {
  try {
    return storage.getItem(key) !== null;
  } catch {
    return true;
  }
}

function markMigrated(storage: ManagerStorage, key: string) {
  try {
    storage.setItem(key, "1");
  } catch {
    // Best-effort local preference; scanning still works with defaults.
  }
}

function browserStorage(): ManagerStorage | null {
  if (typeof window === "undefined") return null;
  return window.localStorage;
}
