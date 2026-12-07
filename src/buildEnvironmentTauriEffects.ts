import { Channel, invoke } from "@tauri-apps/api/core";
import { readEnabledBuildEnvironments, writeEnabledBuildEnvironments } from "./buildEnvironmentSettings";
import type { BuildEnvironmentEffects } from "./buildEnvironmentWorkflow";
import type { BuildEnvironmentScanProgress, BuildEnvironmentScanSnapshot } from "./types";

export function createBuildEnvironmentTauriEffects(): BuildEnvironmentEffects {
  return {
    readEnabled: readEnabledBuildEnvironments,
    writeEnabled: writeEnabledBuildEnvironments,
    scan: (id, onProgress) => {
      const progress = new Channel<BuildEnvironmentScanProgress>(onProgress);
      return invoke<BuildEnvironmentScanSnapshot>("scan_build_environment", {
        id,
        onProgress: progress,
      });
    },
    saveSnapshot: (draft) => invoke("save_build_environment_snapshot", { draft }),
  };
}
