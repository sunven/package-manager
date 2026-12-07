use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CommandEnvelope {
    pub(crate) program: String,
    pub(crate) args: Vec<String>,
    pub(crate) preview: String,
    pub(crate) timeout_ms: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CommandRun {
    pub(crate) envelope: CommandEnvelope,
    pub(crate) stdout: String,
    pub(crate) stderr: String,
    pub(crate) exit_code: Option<i32>,
    pub(crate) duration_ms: u128,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CommandFailure {
    pub(crate) kind: FailureKind,
    pub(crate) message: String,
    pub(crate) command: Option<CommandEnvelope>,
    pub(crate) stdout: String,
    pub(crate) stderr: String,
}

#[derive(Debug, Clone, Serialize)]
pub(crate) enum FailureKind {
    MissingBinary,
    MissingPath,
    CommandFailed,
    ParseFailure,
    PermissionDenied,
    Timeout,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PackageRow {
    pub(crate) observation_id: String,
    pub(crate) observed_versions: Option<Vec<String>>,
    pub(crate) name: String,
    pub(crate) version: String,
    pub(crate) path: Option<String>,
    pub(crate) source: String,
    pub(crate) kind: PackageKind,
    pub(crate) signals: Vec<PackageSignal>,
    pub(crate) actions: Vec<CommandEnvelope>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(crate) enum PackageKind {
    Generic,
    Formula,
    Cask,
    MavenArtifact,
    PythonDistribution,
    DockerImage,
    DockerContainer,
    DockerVolume,
    BunPackage,
    UvTool,
    UvPython,
    FlutterVersion,
    AndroidSdkComponent,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(crate) enum PackageSignal {
    Current,
    Outdated,
    Leaf,
    DuplicateVersions,
    Snapshot,
    Editable,
    UserSite,
    DirectUrl,
    Dangling,
    Unused,
    Running,
    Stopped,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PathInfo {
    pub(crate) label: String,
    pub(crate) kind: PathKind,
    pub(crate) path: String,
    pub(crate) size: DiskUsage,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(crate) enum PathKind {
    Cache,
    NpxCache,
    Store,
    GlobalModules,
    GlobalDir,
    NvmDir,
    NvmNodeVersions,
    CargoBin,
    CargoRegistryCache,
    CargoRegistrySource,
    CargoGitCache,
    CargoGitCheckouts,
    DockerConfig,
    DockerBuildx,
    DockerDesktopData,
    BunInstall,
    BunCache,
    UvTools,
    UvPythonInstallations,
    UvCache,
    FvmVersions,
    FvmGitCache,
    Prefix,
    Cellar,
    Caskroom,
    LocalRepository,
    SitePackages,
    UserSite,
    AndroidSdkRoot,
    CorepackCache,
    XcodeDerivedData,
    XcodeArchives,
    XcodeDeviceSupport,
    XcodeSimulatorCaches,
    XcodeSimulatorDevices,
    XcodePreviews,
    GradleCaches,
    GradleWrapperDists,
    GradleDaemon,
    GradleNative,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DiskUsage {
    pub(crate) status: DiskUsageStatus,
    pub(crate) bytes: Option<u64>,
    pub(crate) human: Option<String>,
    pub(crate) files: u64,
    pub(crate) directories: u64,
    pub(crate) skipped: u64,
    pub(crate) message: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub(crate) enum DiskUsageStatus {
    Pending,
    Ready,
    Missing,
    PermissionDenied,
    Error,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManagerSnapshot {
    pub(crate) scope_key: Option<String>,
    pub(crate) id: ManagerId,
    pub(crate) label: String,
    pub(crate) status: ManagerStatus,
    pub(crate) version: Option<String>,
    pub(crate) packages: Vec<PackageRow>,
    pub(crate) paths: Vec<PathInfo>,
    pub(crate) commands: Vec<CommandEnvelope>,
    pub(crate) failures: Vec<CommandFailure>,
    pub(crate) unsupported_reason: Option<String>,
    pub(crate) homebrew: Option<HomebrewMaintenance>,
    pub(crate) maven: Option<MavenRepositoryHealth>,
    pub(crate) pip: Option<PipEnvironmentHealth>,
    pub(crate) docker: Option<DockerResourceHealth>,
    pub(crate) android_sdk: Option<AndroidSdkMaintenance>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HomebrewMaintenance {
    pub(crate) formula_count: usize,
    pub(crate) cask_count: usize,
    pub(crate) outdated_count: usize,
    pub(crate) leaf_count: usize,
    pub(crate) outdated: Vec<String>,
    pub(crate) leaves: Vec<String>,
    pub(crate) cleanup: HomebrewCleanupPreview,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HomebrewCleanupPreview {
    pub(crate) status: AsyncStatus,
    pub(crate) command: CommandEnvelope,
    pub(crate) raw_output: String,
    pub(crate) reclaimed_bytes: Option<u64>,
    pub(crate) reclaimed_human: Option<String>,
    pub(crate) message: Option<String>,
    pub(crate) failure: Option<CommandFailure>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MavenRepositoryHealth {
    pub(crate) local_repository: String,
    pub(crate) artifact_count: usize,
    pub(crate) version_count: usize,
    pub(crate) snapshot_count: usize,
    pub(crate) duplicate_artifact_count: usize,
    pub(crate) top_duplicate_artifacts: Vec<MavenDuplicateArtifact>,
    pub(crate) repository_scan_status: RepositoryScanStatus,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MavenDuplicateArtifact {
    pub(crate) coordinate: String,
    pub(crate) version_count: usize,
    pub(crate) versions: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RepositoryScanStatus {
    pub(crate) partial: bool,
    pub(crate) scanned_version_dirs: usize,
    pub(crate) skipped: usize,
    pub(crate) message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PipEnvironmentHealth {
    pub(crate) python_version: String,
    pub(crate) python_executable: String,
    pub(crate) pip_version: String,
    pub(crate) environment_kind: PipEnvironmentKind,
    pub(crate) site_packages: Option<String>,
    pub(crate) user_site: Option<String>,
    pub(crate) installed_count: usize,
    pub(crate) outdated_count: usize,
    pub(crate) editable_count: usize,
    pub(crate) direct_url_count: usize,
    pub(crate) cache: PipCacheInfo,
    pub(crate) inspect_status: AsyncStatus,
    pub(crate) outdated_status: AsyncStatus,
    pub(crate) outdated_message: Option<String>,
    pub(crate) outdated_failure: Option<CommandFailure>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(crate) enum PipEnvironmentKind {
    System,
    User,
    VirtualEnv,
    Unknown,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PipCacheInfo {
    pub(crate) dir: Option<String>,
    pub(crate) raw_info: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PipOutdatedPreview {
    pub(crate) status: AsyncStatus,
    pub(crate) command: CommandEnvelope,
    pub(crate) outdated: Vec<String>,
    pub(crate) message: Option<String>,
    pub(crate) failure: Option<CommandFailure>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum NpmMaintenanceOperation {
    UninstallGlobalPackage {
        #[serde(rename = "packageName")]
        package_name: String,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum PnpmMaintenanceOperation {
    UninstallGlobalPackage {
        #[serde(rename = "packageName")]
        package_name: String,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum AndroidSdkMaintenanceOperation {
    UninstallSdkComponent {
        #[serde(rename = "packageId")]
        package_id: String,
        #[serde(rename = "sdkRoot")]
        sdk_root: String,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MaintenanceRunPreview {
    pub(crate) status: AsyncStatus,
    pub(crate) command: CommandEnvelope,
    pub(crate) stdout: String,
    pub(crate) stderr: String,
    pub(crate) message: Option<String>,
    pub(crate) failure: Option<CommandFailure>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AndroidSdkMaintenance {
    pub(crate) cli: Option<AndroidSdkCli>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AndroidSdkCli {
    pub(crate) program: String,
    pub(crate) flavor: AndroidSdkCliFlavor,
    pub(crate) sdk_root: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(crate) enum AndroidSdkCliFlavor {
    Android,
    Sdkmanager,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DockerResourceHealth {
    pub(crate) image_count: usize,
    pub(crate) container_count: usize,
    pub(crate) running_container_count: usize,
    pub(crate) volume_count: usize,
    pub(crate) dangling_image_count: usize,
    pub(crate) unused_image_count: usize,
    pub(crate) disk_usage: Vec<DockerDiskUsageRow>,
    pub(crate) disk_usage_status: AsyncStatus,
    pub(crate) disk_usage_message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DockerDiskUsageRow {
    pub(crate) resource_type: String,
    pub(crate) total_count: String,
    pub(crate) active_count: String,
    pub(crate) size: String,
    pub(crate) reclaimable: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(crate) enum AsyncStatus {
    Pending,
    Ready,
    Failed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
pub(crate) enum ManagerId {
    Npm,
    Pnpm,
    Yarn,
    Nvm,
    Homebrew,
    Maven,
    Pip,
    Cargo,
    Docker,
    Bun,
    Uv,
    Fvm,
    AndroidSdk,
    Corepack,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub(crate) enum ManagerStatus {
    Ready,
    Missing,
    Unsupported,
    Partial,
    Failed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
pub(crate) enum BuildEnvironmentId {
    Xcode,
    Gradle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(crate) enum BuildEnvironmentStatus {
    Ready,
    Missing,
    Partial,
    Failed,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BuildEnvironmentEntry {
    pub(crate) name: String,
    pub(crate) path: String,
    pub(crate) size: DiskUsage,
    pub(crate) detail: Option<String>,
    #[serde(skip)]
    pub(crate) measure: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BuildEnvironmentInventory {
    pub(crate) id: String,
    pub(crate) label: String,
    pub(crate) path: Option<String>,
    pub(crate) entries: Vec<BuildEnvironmentEntry>,
    pub(crate) partial: bool,
    pub(crate) message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BuildEnvironmentSnapshot {
    pub(crate) id: BuildEnvironmentId,
    pub(crate) label: String,
    pub(crate) status: BuildEnvironmentStatus,
    pub(crate) scope_key: Option<String>,
    pub(crate) paths: Vec<PathInfo>,
    pub(crate) inventories: Vec<BuildEnvironmentInventory>,
    pub(crate) failures: Vec<CommandFailure>,
    pub(crate) problems: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BuildEnvironmentScanSnapshot {
    pub(crate) scan_duration_ms: u128,
    pub(crate) environment: BuildEnvironmentSnapshot,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(tag = "phase", rename_all = "camelCase")]
pub(crate) enum BuildEnvironmentScanProgress {
    Reading,
    Measuring { completed: usize, total: usize },
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManagerScanSnapshot {
    pub(crate) scan_duration_ms: u128,
    pub(crate) manager: ManagerSnapshot,
    pub(crate) diagnostics: crate::scan_diagnostics::ScanDiagnostics,
    pub(crate) problems: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(tag = "phase", rename_all = "camelCase")]
pub(crate) enum ManagerScanProgress {
    Reading,
    Measuring { completed: usize, total: usize },
    HydratingHomebrew,
    HydratingPip,
}

/// Overall result of running a cleanup plan.
///
/// A plan is a step sequence, so "it worked" and "it broke" are not the only
/// possibilities: a later step can fail after an earlier one already deleted
/// something. Deliberately distinct from `ManagerStatus::Partial`, which means
/// "manager partially usable" — a different concept (see `CONTEXT.md`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(crate) enum CleanupOutcome {
    Succeeded,
    PartiallyCompleted,
    Failed,
    NoPlan,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(crate) enum CleanupStepState {
    Succeeded,
    Failed,
    /// Never ran, because an earlier step failed and the plan stopped.
    Skipped,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CleanupStepResult {
    /// What the step did, in user-facing terms. Guarded deletions have no
    /// command to show, so the label is the only description available.
    pub(crate) label: String,
    pub(crate) command: Option<CommandEnvelope>,
    pub(crate) state: CleanupStepState,
    pub(crate) stdout: String,
    pub(crate) stderr: String,
    pub(crate) failure: Option<CommandFailure>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CacheCleanupRun {
    pub(crate) manager: ManagerId,
    pub(crate) outcome: CleanupOutcome,
    pub(crate) steps: Vec<CleanupStepResult>,
    pub(crate) message: Option<String>,
}

#[derive(Debug, Clone, Copy, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AgeEligibleCounts {
    pub days7: usize,
    pub days30: usize,
}

#[cfg(test)]
mod tests {
    use super::{NpmMaintenanceOperation, PnpmMaintenanceOperation};

    #[test]
    fn npm_maintenance_operation_accepts_frontend_camel_case_payload() {
        let operation: NpmMaintenanceOperation = serde_json::from_str(
            r#"{"kind":"uninstallGlobalPackage","packageName":"@scope/tool"}"#,
        )
        .expect("deserialize frontend payload");

        match operation {
            NpmMaintenanceOperation::UninstallGlobalPackage { package_name } => {
                assert_eq!(package_name, "@scope/tool");
            }
        }
    }

    #[test]
    fn pnpm_maintenance_operation_accepts_frontend_camel_case_payload() {
        let uninstall: PnpmMaintenanceOperation = serde_json::from_str(
            r#"{"kind":"uninstallGlobalPackage","packageName":"@scope/tool"}"#,
        )
        .expect("deserialize pnpm uninstall payload");

        match uninstall {
            PnpmMaintenanceOperation::UninstallGlobalPackage { package_name } => {
                assert_eq!(package_name, "@scope/tool");
            }
        }
    }

    #[test]
    fn pnpm_maintenance_no_longer_accepts_a_store_prune_payload() {
        assert!(
            serde_json::from_str::<PnpmMaintenanceOperation>(r#"{"kind":"storePrune"}"#).is_err()
        );
    }
}
