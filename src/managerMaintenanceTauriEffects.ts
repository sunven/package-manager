import { Channel, invoke } from "@tauri-apps/api/core";
import { readEnabledManagers, readManagerOrder, writeEnabledManagers, writeManagerOrder } from "./managerSettings";
import type { ManagerMaintenanceEffects } from "./managerMaintenanceWorkflow";
import type { ManagerScanProgress, ManagerScanSnapshot } from "./types";

export function createManagerMaintenanceTauriEffects(): ManagerMaintenanceEffects {
  return {
    readEnabled: readEnabledManagers,
    readOrder: readManagerOrder,
    writeEnabled: writeEnabledManagers,
    writeOrder: writeManagerOrder,
    scan: (manager, onProgress) => {
      const progress = new Channel<ManagerScanProgress>(onProgress);
      return invoke<ManagerScanSnapshot>("scan_manager", { manager, onProgress: progress });
    },
    saveSnapshot: (draft) => invoke("save_manager_snapshot", { draft }),
    recordVerification: (id, status, message, afterSnapshotId) => invoke("update_maintenance_verification", { id, status, message, afterSnapshotId }),
    clean: (manager, beforeSnapshotId) => invoke("run_cache_cleanup", { manager, beforeSnapshotId: beforeSnapshotId ?? null }),
    uninstall: (manager, packageName, beforeSnapshotId, sdkRoot) => {
      if (manager === "AndroidSdk") {
        return invoke("run_android_sdk_maintenance", {
          beforeSnapshotId: beforeSnapshotId ?? null,
          operation: { kind: "uninstallSdkComponent", packageId: packageName, sdkRoot: sdkRoot ?? "" },
        });
      }
      return invoke(manager === "Pnpm" ? "run_pnpm_maintenance" : "run_npm_maintenance", {
        beforeSnapshotId: beforeSnapshotId ?? null,
        operation: { kind: "uninstallGlobalPackage", packageName },
      });
    },
  };
}
