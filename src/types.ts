export type ManagerId = "Npm" | "Pnpm" | "Yarn" | "Nvm" | "Homebrew" | "Maven" | "Pip" | "Cargo" | "Docker" | "Bun" | "Uv" | "Fvm" | "AndroidSdk" | "Corepack";
export type BuildEnvironmentId = "Xcode" | "Gradle";
export type BuildEnvironmentStatus = "Ready" | "Missing" | "Partial" | "Failed";
export type ManagerStatus = "Ready" | "Missing" | "Unsupported" | "Partial" | "Failed";
export type DiskUsageStatus = "Pending" | "Ready" | "Missing" | "PermissionDenied" | "Error";
export type PathKind =
  | "Cache"
  | "NpxCache"
  | "Store"
  | "GlobalModules"
  | "GlobalDir"
  | "NvmDir"
  | "NvmNodeVersions"
  | "CargoBin"
  | "CargoRegistryCache"
  | "CargoRegistrySource"
  | "CargoGitCache"
  | "CargoGitCheckouts"
  | "DockerConfig"
  | "DockerBuildx"
  | "DockerDesktopData"
  | "BunInstall"
  | "BunCache"
  | "UvTools"
  | "UvPythonInstallations"
  | "UvCache"
  | "FvmVersions"
  | "FvmGitCache"
  | "Prefix"
  | "Cellar"
  | "Caskroom"
  | "LocalRepository"
  | "SitePackages"
  | "UserSite"
  | "AndroidSdkRoot"
  | "CorepackCache"
  | "XcodeDerivedData"
  | "XcodeArchives"
  | "XcodeDeviceSupport"
  | "XcodeSimulatorCaches"
  | "XcodeSimulatorDevices"
  | "XcodePreviews"
  | "GradleCaches"
  | "GradleWrapperDists"
  | "GradleDaemon"
  | "GradleNative";
export type PackageKind =
  | "Generic"
  | "Formula"
  | "Cask"
  | "MavenArtifact"
  | "PythonDistribution"
  | "DockerImage"
  | "DockerContainer"
  | "DockerVolume"
  | "BunPackage"
  | "UvTool"
  | "UvPython"
  | "FlutterVersion"
  | "AndroidSdkComponent";
export type PackageSignal =
  | "Current"
  | "Outdated"
  | "Leaf"
  | "DuplicateVersions"
  | "Snapshot"
  | "Editable"
  | "UserSite"
  | "DirectUrl"
  | "Dangling"
  | "Unused"
  | "Running"
  | "Stopped";
export type AsyncStatus = "Pending" | "Ready" | "Failed";
export type HomebrewFilter = "All" | "Formulae" | "Casks" | "Outdated" | "Leaves";
export type MavenFilter = "All" | "Duplicates" | "Snapshots";
export type PipFilter = "All" | "Outdated" | "Editable" | "UserSite" | "DirectUrl";
export type FailureKind = "MissingBinary" | "MissingPath" | "CommandFailed" | "ParseFailure" | "PermissionDenied" | "Timeout";

export interface CommandEnvelope {
  program: string;
  args: string[];
  preview: string;
  timeoutMs: number;
}

export interface CommandFailure {
  kind: FailureKind;
  message: string;
  command?: CommandEnvelope;
  stdout: string;
  stderr: string;
}

export interface DiskUsage {
  status: DiskUsageStatus;
  bytes: number | null;
  human: string | null;
  files: number;
  directories: number;
  skipped: number;
  message: string | null;
}

export interface PackageRow {
  observationId?: string;
  observedVersions?: string[] | null;
  name: string;
  version: string;
  path: string | null;
  source: string;
  kind: PackageKind;
  signals: PackageSignal[];
  actions: CommandEnvelope[];
}

export interface PathInfo {
  label: string;
  kind: PathKind;
  path: string;
  size: DiskUsage;
}

export interface ManagerSnapshot {
  scopeKey?: string | null;
  id: ManagerId;
  label: string;
  status: ManagerStatus;
  version: string | null;
  packages: PackageRow[];
  paths: PathInfo[];
  commands: CommandEnvelope[];
  failures: CommandFailure[];
  unsupportedReason: string | null;
  homebrew: HomebrewMaintenance | null;
  maven: MavenRepositoryHealth | null;
  pip: PipEnvironmentHealth | null;
  docker: DockerResourceHealth | null;
  androidSdk?: AndroidSdkMaintenance | null;
}

export interface AndroidSdkCli {
  program: string;
  flavor: "Android" | "Sdkmanager";
  sdkRoot: string;
}

export interface AndroidSdkMaintenance {
  cli: AndroidSdkCli | null;
}

export interface HomebrewMaintenance {
  formulaCount: number;
  caskCount: number;
  outdatedCount: number;
  leafCount: number;
  outdated: string[];
  leaves: string[];
  cleanup: HomebrewCleanupPreview;
}

export interface HomebrewCleanupPreview {
  status: AsyncStatus;
  command: CommandEnvelope;
  rawOutput: string;
  reclaimedBytes: number | null;
  reclaimedHuman: string | null;
  message: string | null;
  failure: CommandFailure | null;
}

export interface MavenRepositoryHealth {
  localRepository: string;
  artifactCount: number;
  versionCount: number;
  snapshotCount: number;
  duplicateArtifactCount: number;
  topDuplicateArtifacts: MavenDuplicateArtifact[];
  repositoryScanStatus: RepositoryScanStatus;
}

export interface MavenDuplicateArtifact {
  coordinate: string;
  versionCount: number;
  versions: string[];
}

export interface RepositoryScanStatus {
  partial: boolean;
  scannedVersionDirs: number;
  skipped: number;
  message: string | null;
}

export interface PipEnvironmentHealth {
  pythonVersion: string;
  pythonExecutable: string;
  pipVersion: string;
  environmentKind: "System" | "User" | "VirtualEnv" | "Unknown";
  sitePackages: string | null;
  userSite: string | null;
  installedCount: number;
  outdatedCount: number;
  editableCount: number;
  directUrlCount: number;
  cache: PipCacheInfo;
  inspectStatus: AsyncStatus;
  outdatedStatus: AsyncStatus;
  outdatedMessage: string | null;
  outdatedFailure?: CommandFailure | null;
}

export interface PipCacheInfo {
  dir: string | null;
  rawInfo: string;
}

export type CleanupOutcome = "Succeeded" | "PartiallyCompleted" | "Failed" | "NoPlan";
export type CleanupStepState = "Succeeded" | "Failed" | "Skipped";

export interface CleanupStepResult {
  label: string;
  command: CommandEnvelope | null;
  state: CleanupStepState;
  stdout: string;
  stderr: string;
  failure: CommandFailure | null;
}

export interface CacheCleanupRun {
  historyId?: string | null;
  historyWarning?: string | null;
  manager: ManagerId;
  outcome: CleanupOutcome;
  steps: CleanupStepResult[];
  message: string | null;
}

export interface MaintenanceRunPreview {
  historyId?: string | null;
  historyWarning?: string | null;
  status: AsyncStatus;
  command: CommandEnvelope;
  stdout: string;
  stderr: string;
  message: string | null;
  failure: CommandFailure | null;
}

export interface DockerResourceHealth {
  imageCount: number;
  containerCount: number;
  runningContainerCount: number;
  volumeCount: number;
  danglingImageCount: number;
  unusedImageCount: number;
  diskUsage: DockerDiskUsageRow[];
  diskUsageStatus: AsyncStatus;
  diskUsageMessage: string | null;
}

export interface DockerDiskUsageRow {
  resourceType: string;
  totalCount: string;
  activeCount: string;
  size: string;
  reclaimable: string;
}

export interface ManagerScanSnapshot {
  scanDurationMs: number;
  manager: ManagerSnapshot;
  diagnostics?: ScanDiagnostics;
  problems: string | null;
}

export type ManagerScanProgress =
  | { phase: "reading" }
  | { phase: "measuring"; completed: number; total: number }
  | { phase: "hydratingHomebrew" }
  | { phase: "hydratingPip" };

export interface ScanDiagnostics {
  pathEntries: string[];
  executables: { program: string; resolvedPath: string | null }[];
}

export interface BuildEnvironmentEntry {
  name: string;
  path: string;
  size: DiskUsage;
  detail: string | null;
}

export interface BuildEnvironmentInventory {
  id: string;
  label: string;
  path: string | null;
  entries: BuildEnvironmentEntry[];
  partial: boolean;
  message: string | null;
}

export interface BuildEnvironmentSnapshot {
  id: BuildEnvironmentId;
  label: string;
  status: BuildEnvironmentStatus;
  scopeKey: string | null;
  paths: PathInfo[];
  inventories: BuildEnvironmentInventory[];
  failures: CommandFailure[];
  problems: string | null;
}

export interface BuildEnvironmentScanSnapshot {
  scanDurationMs: number;
  environment: BuildEnvironmentSnapshot;
}

export type BuildEnvironmentScanProgress =
  | { phase: "reading" }
  | { phase: "measuring"; completed: number; total: number };

export type MessageTone = "bad" | "ok" | "warn";
export type DisplayStatus = ManagerStatus | BuildEnvironmentStatus | DiskUsageStatus | AsyncStatus | "Scanning" | "Not scanned" | "neutral";

export interface UiMessage {
  tone: MessageTone;
  title: string;
  message: string;
}

export interface ProjectCleanupSettings {
  rootId: string | null;
  rootPath: string | null;
  maxDepth: number;
  presets: ProjectCleanupPreset[];
  activePresetId: string | null;
  rootMessage: string | null;
}

export interface ProjectCleanupPreset {
  id: string;
  path: string;
  maxDepth: number;
}

export type ProjectDataScanStatus = "Ready" | "Partial";
export type ProjectDataKind = "RustTarget" | "MavenTarget" | "NodeModules";
export type ProjectDataCandidateStatus = "Ready" | "Symlink" | "NotDirectory" | "Unrecognized";
export type DirectoryMeasurementStatus = "Pending" | "Ready" | "Partial" | "Missing" | "PermissionDenied" | "Error";
export type ProjectCleanupStatus = "Succeeded" | "PartiallyCompleted" | "Failed" | "Skipped" | "Rejected";

export interface DirectoryMeasurement {
  status: DirectoryMeasurementStatus;
  bytes: number | null;
  human: string | null;
  files: number;
  directories: number;
  skipped: number;
  latestModifiedMs: number | null;
  message: string | null;
}

export interface ProjectDataCandidate {
  candidateId: string;
  kind: ProjectDataKind;
  projectPath: string;
  directoryPath: string;
  status: ProjectDataCandidateStatus;
  message: string | null;
  measurement: DirectoryMeasurement;
}

export interface ProjectDataScanError {
  path: string;
  message: string;
}

export interface ProjectCounts {
  total: number;
  rust: number;
  node: number;
  maven: number;
}

export interface ProjectDataScan {
  rootId: string;
  scanId: string;
  rootPath: string;
  maxDepth: number;
  status: ProjectDataScanStatus;
  projects: ProjectCounts;
  candidates: ProjectDataCandidate[];
  skipped: number;
  errors: ProjectDataScanError[];
  cargoAvailable: boolean;
  cargoMessage: string | null;
  mavenAvailable: boolean;
  mavenMessage: string | null;
}

export type ProjectScanProgress =
  | { phase: "started"; scanId: string }
  | { phase: "discovered"; scan: ProjectDataScan }
  | { phase: "measured"; candidateId: string; measurement: DirectoryMeasurement };

export interface ProjectScanSummary {
  scanId: string;
  finish: ProjectScanMeasurement;
  finishedAt: number;
  record: ProjectScanRecord | null;
  historyWarning: string | null;
}

export interface ProjectScanCandidateKey {
  kind: ProjectDataKind;
  directoryPath: string;
}

export type ProjectScanMeasurement = "finished" | "stopped";

export interface ProjectScanDiscovery {
  complete: boolean;
  skipped: number;
}

export interface ProjectScanCandidateCounts {
  total: number;
  rustTarget: number;
  mavenTarget: number;
  nodeModules: number;
}

export interface ProjectScanBaseline {
  finishedAt: number;
  projects: ProjectCounts;
  candidates: ProjectScanCandidateCounts;
}

export interface ProjectScanCandidateChanges {
  added: ProjectScanCandidateKey[];
  removed: ProjectScanCandidateKey[];
}

export interface ProjectScanRecord {
  id: string;
  presetId: string;
  scanId: string;
  rootPath: string;
  maxDepth: number;
  finishedAt: number;
  discovery: ProjectScanDiscovery;
  measurement: ProjectScanMeasurement;
  projects: ProjectCounts;
  candidates: ProjectScanCandidateCounts;
  baseline: ProjectScanBaseline | null;
  changes: ProjectScanCandidateChanges | null;
}

export interface PresetScanHistory {
  records: ProjectScanRecord[];
}

export interface ProjectScanHistoryRead {
  histories: Record<string, PresetScanHistory>;
  warning: string | null;
}

export interface ProjectCleanupResult {
  historyWarning?: string | null;
  candidateId: string;
  status: ProjectCleanupStatus;
  command: CommandEnvelope | null;
  beforeBytes: number;
  afterBytes: number;
  cleanedBytes: number;
  measurement: DirectoryMeasurement;
  stdout: string;
  stderr: string;
  message: string | null;
  failure: CommandFailure | null;
}

export type ProjectCleanupBatchOutcome =
  | { kind: "result"; result: ProjectCleanupResult }
  | { kind: "effect-failed"; candidateId: string; message: string };

export type ProjectCleanupBatchProgress =
  | { phase: "started"; total: number }
  | {
      phase: "advanced";
      candidateId: string;
      outcome: ProjectCleanupBatchOutcome;
      completedCount: number;
      cleanedBytes: number;
    };
