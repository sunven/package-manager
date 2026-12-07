import type { ArchivedPath } from "./managerHistory";
import type { BuildEnvironmentId, BuildEnvironmentSnapshot } from "./types";

export interface ArchivedBuildEnvironmentInventory {
  id: string;
  label: string;
  entryCount: number;
  bytes: number | null;
  complete: boolean;
}

export interface BuildEnvironmentSnapshotDraft {
  buildEnvironmentId: BuildEnvironmentId;
  status: string;
  scopeKey: string | null;
  complete: boolean;
  paths: ArchivedPath[];
  inventories: ArchivedBuildEnvironmentInventory[];
  message: string | null;
}

export interface ArchivedBuildEnvironmentSnapshot extends BuildEnvironmentSnapshotDraft {
  id: string;
  capturedAt: number;
}

export interface BuildEnvironmentHistory {
  snapshots: ArchivedBuildEnvironmentSnapshot[];
  warnings: string[];
}

export function buildEnvironmentSnapshotDraft(
  snapshot: BuildEnvironmentSnapshot,
  message: string | null,
): BuildEnvironmentSnapshotDraft {
  const paths = snapshot.paths.map((path) => ({
    kind: path.kind,
    label: path.label,
    path: path.path,
    bytes: path.size.bytes,
    complete: path.size.status === "Ready" && path.size.skipped === 0 && path.size.bytes !== null,
  }));
  const inventories = snapshot.inventories.map((inventory) => {
    const measured = inventory.entries.filter((entry) => entry.size.bytes !== null);
    const bytes = measured.length === inventory.entries.length
      ? measured.reduce((total, entry) => total + (entry.size.bytes ?? 0), 0)
      : null;
    return {
      id: inventory.id,
      label: inventory.label,
      entryCount: inventory.entries.length,
      bytes,
      complete: !inventory.partial,
    };
  });
  const readable = snapshot.status === "Ready"
    && !snapshot.paths.some((path) => path.size.status === "Error" || path.size.status === "PermissionDenied")
    && inventories.every((inventory) => inventory.complete);
  return {
    buildEnvironmentId: snapshot.id,
    status: snapshot.status,
    scopeKey: snapshot.scopeKey,
    complete: readable,
    paths,
    inventories,
    message,
  };
}

export interface BuildEnvironmentPathChange {
  key: string;
  label: string;
  path: string;
  before: number | null;
  after: number | null;
  delta: number | null;
}

export interface BuildEnvironmentInventoryChange {
  id: string;
  label: string;
  beforeCount: number | null;
  afterCount: number | null;
  beforeBytes: number | null;
  afterBytes: number | null;
  bytesDelta: number | null;
}

export interface BuildEnvironmentDifference {
  issue: string | null;
  paths: BuildEnvironmentPathChange[];
  inventories: BuildEnvironmentInventoryChange[];
}

export function compareBuildEnvironmentSnapshots(
  before: ArchivedBuildEnvironmentSnapshot,
  after: ArchivedBuildEnvironmentSnapshot,
): BuildEnvironmentDifference {
  const sameSource = before.buildEnvironmentId === after.buildEnvironmentId
    && Boolean(before.scopeKey)
    && before.scopeKey === after.scopeKey;
  const issue = !sameSource
    ? "两次观察来源不同或来源无法核实，不能比较路径与清单。"
    : !before.complete || !after.complete
      ? "至少一轮观察不完整，不能比较路径与清单。"
      : null;

  const key = (path: ArchivedPath) => JSON.stringify([path.kind, path.path]);
  const oldPaths = new Map(before.paths.map((path) => [key(path), path]));
  const newPaths = new Map(after.paths.map((path) => [key(path), path]));
  const paths = [...new Set([...oldPaths.keys(), ...newPaths.keys()])].map((id) => {
    const oldPath = oldPaths.get(id);
    const newPath = newPaths.get(id);
    const path = newPath ?? oldPath!;
    const beforeBytes = oldPath?.bytes ?? null;
    const afterBytes = newPath?.bytes ?? null;
    return {
      key: id,
      label: path.label,
      path: path.path,
      before: beforeBytes,
      after: afterBytes,
      delta: !issue && oldPath?.complete && newPath?.complete && beforeBytes !== null && afterBytes !== null
        ? afterBytes - beforeBytes
        : null,
    };
  });

  const oldInventories = new Map(before.inventories.map((inventory) => [inventory.id, inventory]));
  const newInventories = new Map(after.inventories.map((inventory) => [inventory.id, inventory]));
  const inventories = [...new Set([...oldInventories.keys(), ...newInventories.keys()])].map((id) => {
    const oldInventory = oldInventories.get(id);
    const newInventory = newInventories.get(id);
    const inventory = newInventory ?? oldInventory!;
    const beforeBytes = oldInventory?.bytes ?? null;
    const afterBytes = newInventory?.bytes ?? null;
    return {
      id,
      label: inventory.label,
      beforeCount: oldInventory?.entryCount ?? null,
      afterCount: newInventory?.entryCount ?? null,
      beforeBytes,
      afterBytes,
      bytesDelta: !issue && oldInventory?.complete && newInventory?.complete && beforeBytes !== null && afterBytes !== null
        ? afterBytes - beforeBytes
        : null,
    };
  });

  return { issue, paths, inventories };
}
