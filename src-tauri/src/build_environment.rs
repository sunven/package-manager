//! Build environments are not package managers. Xcode and Gradle expose
//! global derived data with paths and inventories, but no package list.
//! This module only observes; cleanup lives behind the safe action layer.

use crate::command::run_command;
use crate::disk_usage::{disk_usage, path_info};
use crate::types::{
    BuildEnvironmentEntry, BuildEnvironmentId, BuildEnvironmentInventory,
    BuildEnvironmentScanProgress, BuildEnvironmentScanSnapshot, BuildEnvironmentSnapshot,
    BuildEnvironmentStatus, CommandFailure, DiskUsage, DiskUsageStatus, FailureKind, PathKind,
};
use serde_json::Value;
use std::collections::HashSet;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const MAX_INVENTORY_ENTRIES: usize = 500;

fn home_dir() -> Option<PathBuf> {
    env::var_os("HOME")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
}

fn label(id: BuildEnvironmentId) -> &'static str {
    match id {
        BuildEnvironmentId::Xcode => "Xcode",
        BuildEnvironmentId::Gradle => "Gradle",
    }
}

fn failure(kind: FailureKind, message: &str) -> CommandFailure {
    CommandFailure {
        kind,
        message: message.to_string(),
        command: None,
        stdout: String::new(),
        stderr: String::new(),
    }
}

fn pending_size() -> DiskUsage {
    DiskUsage {
        status: DiskUsageStatus::Pending,
        bytes: None,
        human: None,
        files: 0,
        directories: 0,
        skipped: 0,
        message: Some("等待占用扫描".to_string()),
    }
}

fn unmeasured_size(reason: &str) -> DiskUsage {
    DiskUsage {
        status: DiskUsageStatus::Pending,
        bytes: None,
        human: None,
        files: 0,
        directories: 0,
        skipped: 0,
        message: Some(reason.to_string()),
    }
}

fn measure_entry(path: &Path) -> DiskUsage {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.file_type().is_symlink() => unmeasured_size("符号链接未跟随"),
        _ => disk_usage(path),
    }
}

fn empty_snapshot(id: BuildEnvironmentId) -> BuildEnvironmentSnapshot {
    BuildEnvironmentSnapshot {
        id,
        label: label(id).to_string(),
        status: BuildEnvironmentStatus::Missing,
        scope_key: None,
        paths: Vec::new(),
        inventories: Vec::new(),
        failures: Vec::new(),
        problems: None,
    }
}

fn scope_key(id: BuildEnvironmentId, roots: &[PathBuf]) -> Option<String> {
    let mut resolved = Vec::new();
    for root in roots {
        if root.as_os_str().is_empty() || !root.is_absolute() {
            return None;
        }
        match fs::canonicalize(root) {
            Ok(path) => resolved.push(path.display().to_string()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                resolved.push(root.display().to_string())
            }
            Err(_) => return None,
        }
    }
    resolved.sort();
    resolved.dedup();
    if resolved.is_empty() {
        return None;
    }
    serde_json::to_string(&(id, resolved)).ok()
}

fn read_directory_inventory(
    id: &str,
    label: &str,
    path: &Path,
    detail_for_file: bool,
) -> BuildEnvironmentInventory {
    let mut entries = Vec::new();
    let mut partial = false;
    let mut message = None;

    match fs::read_dir(path) {
        Ok(read_dir) => {
            for entry in read_dir {
                match entry {
                    Ok(entry) => {
                        let name = entry.file_name().to_string_lossy().into_owned();
                        let entry_path = entry.path();
                        let detail = if detail_for_file {
                            fs::symlink_metadata(&entry_path).ok().map(|metadata| {
                                let file_type = metadata.file_type();
                                if file_type.is_symlink() {
                                    "符号链接".to_string()
                                } else if file_type.is_dir() {
                                    "目录".to_string()
                                } else {
                                    "文件".to_string()
                                }
                            })
                        } else {
                            None
                        };
                        entries.push(BuildEnvironmentEntry {
                            name,
                            path: entry_path.display().to_string(),
                            size: pending_size(),
                            detail,
                            measure: true,
                        });
                    }
                    Err(error) => {
                        partial = true;
                        message = Some(format!("无法读取部分条目：{error}"));
                    }
                }
            }
        }
        Err(error) => {
            partial = true;
            message = Some(format!("无法读取 {}：{error}", path.display()));
        }
    }

    entries.sort_by(|left, right| left.name.cmp(&right.name));
    if entries.len() > MAX_INVENTORY_ENTRIES {
        entries.truncate(MAX_INVENTORY_ENTRIES);
        partial = true;
        message = Some(format!(
            "清单超过 {MAX_INVENTORY_ENTRIES} 项，仅保留前 {MAX_INVENTORY_ENTRIES} 项；占用仍按整个目录统计。"
        ));
    }

    BuildEnvironmentInventory {
        id: id.to_string(),
        label: label.to_string(),
        path: Some(path.display().to_string()),
        entries,
        partial,
        message,
    }
}

fn measure_all(
    snapshot: &mut BuildEnvironmentSnapshot,
    progress: &dyn Fn(BuildEnvironmentScanProgress),
) {
    let total = snapshot.paths.len()
        + snapshot
            .inventories
            .iter()
            .map(|inventory| {
                inventory
                    .entries
                    .iter()
                    .filter(|entry| entry.measure)
                    .count()
            })
            .sum::<usize>();
    progress(BuildEnvironmentScanProgress::Measuring {
        completed: 0,
        total,
    });

    let mut completed = 0;
    for path in &mut snapshot.paths {
        path.size = disk_usage(Path::new(&path.path));
        completed += 1;
        progress(BuildEnvironmentScanProgress::Measuring { completed, total });
    }
    for inventory in &mut snapshot.inventories {
        for entry in &mut inventory.entries {
            if !entry.measure {
                continue;
            }
            entry.size = measure_entry(Path::new(&entry.path));
            completed += 1;
            progress(BuildEnvironmentScanProgress::Measuring { completed, total });
        }
    }
}

fn compute_status(
    snapshot: &BuildEnvironmentSnapshot,
    source_exists: bool,
) -> BuildEnvironmentStatus {
    if !source_exists {
        return BuildEnvironmentStatus::Missing;
    }
    let path_failed = snapshot.paths.iter().any(|path| {
        matches!(
            path.size.status,
            DiskUsageStatus::Error | DiskUsageStatus::PermissionDenied
        ) || path.size.skipped > 0
    });
    if path_failed
        || !snapshot.failures.is_empty()
        || snapshot.inventories.iter().any(|item| item.partial)
    {
        return BuildEnvironmentStatus::Partial;
    }
    BuildEnvironmentStatus::Ready
}

fn problems(snapshot: &BuildEnvironmentSnapshot) -> Option<String> {
    let mut messages = Vec::new();
    for failure in &snapshot.failures {
        messages.push(failure.message.clone());
    }
    for path in &snapshot.paths {
        if matches!(
            path.size.status,
            DiskUsageStatus::Error | DiskUsageStatus::PermissionDenied
        ) || path.size.skipped > 0
        {
            messages.push(format!(
                "{}：{}",
                path.label,
                path.size
                    .message
                    .clone()
                    .unwrap_or_else(|| "目录读取不完整".to_string())
            ));
        }
    }
    for inventory in &snapshot.inventories {
        if inventory.partial {
            messages.push(format!(
                "{}：{}",
                inventory.label,
                inventory
                    .message
                    .clone()
                    .unwrap_or_else(|| "清单读取不完整".to_string())
            ));
        }
    }
    if messages.is_empty() && snapshot.status == BuildEnvironmentStatus::Failed {
        messages.push("构建环境扫描失败".to_string());
    }
    let mut seen = HashSet::new();
    let unique = messages
        .into_iter()
        .filter(|message| seen.insert(message.clone()))
        .collect::<Vec<_>>();
    if unique.is_empty() {
        None
    } else {
        Some(unique.join("；"))
    }
}

fn runtime_label(runtime_key: &str) -> String {
    let suffix = runtime_key
        .strip_prefix("com.apple.CoreSimulator.SimRuntime.")
        .unwrap_or(runtime_key);
    let mut parts = suffix.splitn(2, '-');
    let family = parts.next().unwrap_or(suffix);
    match parts.next() {
        Some(version) => format!("{family} {}", version.replace('-', ".")),
        None => suffix.to_string(),
    }
}

fn parse_simulator_inventory(stdout: &str) -> Result<BuildEnvironmentInventory, String> {
    let value: Value =
        serde_json::from_str(stdout).map_err(|error| format!("无法解析 simctl 输出：{error}"))?;
    let devices = value
        .get("devices")
        .and_then(Value::as_object)
        .ok_or_else(|| "simctl 输出缺少 devices".to_string())?;
    let mut entries = Vec::new();
    for (runtime_key, list) in devices {
        let runtime = runtime_label(runtime_key);
        let Some(list) = list.as_array() else {
            continue;
        };
        for device in list {
            let Some(name) = device.get("name").and_then(Value::as_str) else {
                continue;
            };
            let state = device
                .get("state")
                .and_then(Value::as_str)
                .unwrap_or("Unknown");
            let available = device
                .get("isAvailable")
                .and_then(Value::as_bool)
                .unwrap_or(true);
            let availability_error = device
                .get("availabilityError")
                .and_then(Value::as_str)
                .filter(|value| !value.is_empty());
            let mut detail = format!("{runtime} · {state}");
            if !available {
                detail.push_str(" · 不可用");
            }
            if let Some(error) = availability_error {
                detail.push_str(" · ");
                detail.push_str(error);
            }
            entries.push(BuildEnvironmentEntry {
                name: name.to_string(),
                path: device
                    .get("dataPath")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string(),
                size: unmeasured_size("未单独测量"),
                detail: Some(detail),
                measure: false,
            });
        }
    }
    entries.sort_by(|left, right| left.name.cmp(&right.name));
    let mut partial = false;
    let mut message = None;
    if entries.len() > MAX_INVENTORY_ENTRIES {
        entries.truncate(MAX_INVENTORY_ENTRIES);
        partial = true;
        message = Some(format!(
            "设备超过 {MAX_INVENTORY_ENTRIES} 个，仅保留前 {MAX_INVENTORY_ENTRIES} 个；总占用仍按设备目录统计。"
        ));
    }
    Ok(BuildEnvironmentInventory {
        id: "simulators".to_string(),
        label: "模拟器设备".to_string(),
        path: None,
        entries,
        partial,
        message,
    })
}

fn simulator_inventory() -> Result<BuildEnvironmentInventory, CommandFailure> {
    let run = run_command(
        "xcrun",
        &["simctl", "list", "devices", "--json"],
        Duration::from_secs(10),
    )?;
    parse_simulator_inventory(&run.stdout).map_err(|message| CommandFailure {
        kind: FailureKind::ParseFailure,
        message,
        command: Some(run.envelope.clone()),
        stdout: run.stdout,
        stderr: run.stderr,
    })
}

fn scan_xcode_with_home(
    home: Option<&Path>,
    simulators: impl FnOnce() -> Result<BuildEnvironmentInventory, CommandFailure>,
    progress: &dyn Fn(BuildEnvironmentScanProgress),
) -> BuildEnvironmentSnapshot {
    let mut snapshot = empty_snapshot(BuildEnvironmentId::Xcode);
    let Some(home) = home else {
        snapshot.failures.push(failure(
            FailureKind::MissingPath,
            "无法解析用户主目录，Xcode 开发数据不可观察",
        ));
        snapshot.problems = problems(&snapshot);
        return snapshot;
    };

    let xcode_root = home.join("Library").join("Developer").join("Xcode");
    let simulator_root = home.join("Library").join("Developer").join("CoreSimulator");
    let source_exists = xcode_root.is_dir() || simulator_root.is_dir();
    snapshot.status = if source_exists {
        BuildEnvironmentStatus::Ready
    } else {
        BuildEnvironmentStatus::Missing
    };

    for (label, kind, path) in [
        (
            "DerivedData",
            PathKind::XcodeDerivedData,
            xcode_root.join("DerivedData"),
        ),
        (
            "Archives",
            PathKind::XcodeArchives,
            xcode_root.join("Archives"),
        ),
        (
            "iOS DeviceSupport",
            PathKind::XcodeDeviceSupport,
            xcode_root.join("iOS DeviceSupport"),
        ),
        (
            "模拟器缓存",
            PathKind::XcodeSimulatorCaches,
            simulator_root.join("Caches"),
        ),
        (
            "模拟器设备",
            PathKind::XcodeSimulatorDevices,
            simulator_root.join("Devices"),
        ),
        (
            "SwiftUI Previews",
            PathKind::XcodePreviews,
            xcode_root.join("UserData").join("Previews"),
        ),
    ] {
        snapshot
            .paths
            .push(path_info(label, kind, path.display().to_string()));
    }

    for (id, label, path) in [
        ("derivedData", "DerivedData", xcode_root.join("DerivedData")),
        ("archives", "Archives", xcode_root.join("Archives")),
        (
            "deviceSupport",
            "iOS DeviceSupport",
            xcode_root.join("iOS DeviceSupport"),
        ),
    ] {
        if path.is_dir() {
            snapshot
                .inventories
                .push(read_directory_inventory(id, label, &path, true));
        }
    }

    match simulators() {
        Ok(inventory) => snapshot.inventories.push(inventory),
        Err(error) => snapshot.failures.push(error),
    }

    measure_all(&mut snapshot, progress);
    snapshot.scope_key = scope_key(BuildEnvironmentId::Xcode, &[xcode_root, simulator_root]);
    snapshot.status = compute_status(&snapshot, source_exists);
    snapshot.problems = problems(&snapshot);
    snapshot
}

fn scan_gradle_with_home(
    home: Option<&Path>,
    progress: &dyn Fn(BuildEnvironmentScanProgress),
) -> BuildEnvironmentSnapshot {
    let mut snapshot = empty_snapshot(BuildEnvironmentId::Gradle);
    let Some(home) = home else {
        snapshot.failures.push(failure(
            FailureKind::MissingPath,
            "无法解析用户主目录，Gradle 缓存不可观察",
        ));
        snapshot.problems = problems(&snapshot);
        return snapshot;
    };

    let root = home.join(".gradle");
    let source_exists = root.is_dir();
    snapshot.status = if source_exists {
        BuildEnvironmentStatus::Ready
    } else {
        BuildEnvironmentStatus::Missing
    };

    for (label, kind, path) in [
        ("Gradle 缓存", PathKind::GradleCaches, root.join("caches")),
        (
            "wrapper 分发",
            PathKind::GradleWrapperDists,
            root.join("wrapper").join("dists"),
        ),
        ("daemon 日志", PathKind::GradleDaemon, root.join("daemon")),
        ("native 缓存", PathKind::GradleNative, root.join("native")),
    ] {
        snapshot
            .paths
            .push(path_info(label, kind, path.display().to_string()));
    }

    for (id, label, path) in [
        ("caches", "Gradle 缓存", root.join("caches")),
        (
            "wrapperDists",
            "wrapper 分发",
            root.join("wrapper").join("dists"),
        ),
        ("daemon", "daemon 日志", root.join("daemon")),
        ("native", "native 缓存", root.join("native")),
    ] {
        if path.is_dir() {
            snapshot
                .inventories
                .push(read_directory_inventory(id, label, &path, true));
        }
    }

    measure_all(&mut snapshot, progress);
    snapshot.scope_key = scope_key(BuildEnvironmentId::Gradle, &[root]);
    snapshot.status = compute_status(&snapshot, source_exists);
    snapshot.problems = problems(&snapshot);
    snapshot
}

pub(crate) fn scan_build_environment(
    id: BuildEnvironmentId,
    progress: &dyn Fn(BuildEnvironmentScanProgress),
) -> BuildEnvironmentScanSnapshot {
    let started = Instant::now();
    progress(BuildEnvironmentScanProgress::Reading);
    let home = home_dir();
    let mut snapshot = match id {
        BuildEnvironmentId::Xcode => {
            scan_xcode_with_home(home.as_deref(), simulator_inventory, progress)
        }
        BuildEnvironmentId::Gradle => scan_gradle_with_home(home.as_deref(), progress),
    };
    snapshot.problems = problems(&snapshot);
    BuildEnvironmentScanSnapshot {
        scan_duration_ms: started.elapsed().as_millis(),
        environment: snapshot,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn write_file(path: &Path, contents: &[u8]) {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(path, contents).unwrap();
    }

    #[test]
    fn gradle_scan_reports_paths_inventories_and_sizes() {
        let home = tempfile::tempdir().unwrap();
        write_file(
            &home.path().join(".gradle/caches/8.14/transforms/a.bin"),
            &[1_u8; 64],
        );
        write_file(
            &home
                .path()
                .join(".gradle/wrapper/dists/gradle-8.14-bin/lib/a.jar"),
            &[2_u8; 32],
        );
        write_file(&home.path().join(".gradle/daemon/8.14/daemon.log"), b"log");
        write_file(&home.path().join(".gradle/native/linux/a.bin"), &[3_u8; 8]);

        let snapshot = scan_gradle_with_home(Some(home.path()), &|_| {});

        assert_eq!(snapshot.id, BuildEnvironmentId::Gradle);
        assert_eq!(snapshot.status, BuildEnvironmentStatus::Ready);
        assert_eq!(snapshot.paths.len(), 4);
        assert!(snapshot
            .paths
            .iter()
            .any(|path| path.kind == PathKind::GradleCaches
                && path.size.status == DiskUsageStatus::Ready
                && path.size.bytes.unwrap_or_default() > 0));
        let caches = snapshot
            .inventories
            .iter()
            .find(|inventory| inventory.id == "caches")
            .expect("caches inventory");
        assert!(caches.entries.iter().any(|entry| entry.name == "8.14"));
        assert!(caches
            .entries
            .iter()
            .all(|entry| entry.size.status == DiskUsageStatus::Ready));
        assert!(snapshot.scope_key.is_some());
        assert_eq!(snapshot.problems, None);
    }

    #[test]
    fn missing_gradle_home_is_missing_without_inventing_zero() {
        let home = tempfile::tempdir().unwrap();
        let snapshot = scan_gradle_with_home(Some(home.path()), &|_| {});

        assert_eq!(snapshot.status, BuildEnvironmentStatus::Missing);
        assert!(snapshot
            .paths
            .iter()
            .all(|path| path.size.status == DiskUsageStatus::Missing));
        assert!(snapshot.inventories.is_empty());
    }

    #[test]
    fn missing_home_is_missing_and_reports_the_reason() {
        let snapshot = scan_gradle_with_home(None, &|_| {});

        assert_eq!(snapshot.status, BuildEnvironmentStatus::Missing);
        assert_eq!(snapshot.failures.len(), 1);
        assert!(snapshot.failures[0].message.contains("主目录"));
        assert!(snapshot
            .problems
            .as_deref()
            .unwrap_or_default()
            .contains("主目录"));
    }

    #[cfg(unix)]
    #[test]
    fn symlinked_inventory_entries_are_listed_but_not_followed() {
        use std::os::unix::fs::symlink;

        let home = tempfile::tempdir().unwrap();
        let target = home.path().join("outside");
        write_file(&target.join("data.bin"), &[9_u8; 128]);
        let derived = home.path().join(".gradle/caches/linked");
        fs::create_dir_all(home.path().join(".gradle/caches")).unwrap();
        symlink(&target, &derived).unwrap();

        let snapshot = scan_gradle_with_home(Some(home.path()), &|_| {});
        let caches = snapshot
            .inventories
            .iter()
            .find(|inventory| inventory.id == "caches")
            .expect("caches inventory");
        let linked = caches
            .entries
            .iter()
            .find(|entry| entry.name == "linked")
            .expect("linked entry");

        assert_eq!(linked.size.status, DiskUsageStatus::Pending);
        assert_eq!(linked.size.message.as_deref(), Some("符号链接未跟随"));
    }

    #[test]
    fn xcode_scan_lists_derived_data_archives_and_simulators() {
        let home = tempfile::tempdir().unwrap();
        let xcode = home.path().join("Library/Developer/Xcode");
        write_file(&xcode.join("DerivedData/App-abcd/Build/a.o"), &[1_u8; 64]);
        write_file(
            &xcode.join("Archives/2026-11-22/App.xcarchive/Info.plist"),
            b"plist",
        );
        write_file(
            &home
                .path()
                .join("Library/Developer/CoreSimulator/Devices/UDID/data.bin"),
            &[2_u8; 128],
        );

        let simulators = || {
            Ok(parse_simulator_inventory(
                r#"{"devices":{"com.apple.CoreSimulator.SimRuntime.iOS-26-3":[{"name":"iPhone 17","state":"Shutdown","isAvailable":false,"availabilityError":"runtime profile not found","dataPath":"/tmp/device"}]}}"#,
            )
            .unwrap())
        };
        let snapshot = scan_xcode_with_home(Some(home.path()), simulators, &|_| {});

        assert_eq!(snapshot.id, BuildEnvironmentId::Xcode);
        assert_eq!(snapshot.status, BuildEnvironmentStatus::Ready);
        assert!(snapshot
            .paths
            .iter()
            .any(|path| path.kind == PathKind::XcodeDerivedData
                && path.size.status == DiskUsageStatus::Ready));
        assert!(snapshot
            .inventories
            .iter()
            .any(|inventory| inventory.id == "derivedData"
                && inventory
                    .entries
                    .iter()
                    .any(|entry| entry.name == "App-abcd")));
        assert!(snapshot
            .inventories
            .iter()
            .any(|inventory| inventory.id == "archives"
                && inventory
                    .entries
                    .iter()
                    .any(|entry| entry.name == "2026-11-22")));
        let simulators = snapshot
            .inventories
            .iter()
            .find(|inventory| inventory.id == "simulators")
            .expect("simulator inventory");
        assert_eq!(simulators.entries.len(), 1);
        assert!(simulators.entries[0]
            .detail
            .as_deref()
            .unwrap_or_default()
            .contains("iOS 26.3"));
        assert!(simulators.entries[0]
            .detail
            .as_deref()
            .unwrap_or_default()
            .contains("不可用"));
        assert_eq!(simulators.entries[0].size.status, DiskUsageStatus::Pending);
    }

    #[test]
    fn simulator_command_failure_is_reported_as_partial() {
        let home = tempfile::tempdir().unwrap();
        write_file(
            &home.path().join("Library/Developer/Xcode/DerivedData/a/b"),
            b"data",
        );
        let snapshot = scan_xcode_with_home(
            Some(home.path()),
            || Err(failure(FailureKind::MissingBinary, "xcrun not found")),
            &|_| {},
        );

        assert_eq!(snapshot.status, BuildEnvironmentStatus::Partial);
        assert!(snapshot
            .problems
            .as_deref()
            .unwrap_or_default()
            .contains("xcrun not found"));
    }

    #[test]
    #[ignore]
    fn inspect_real_build_environments() {
        for id in [BuildEnvironmentId::Xcode, BuildEnvironmentId::Gradle] {
            let result = scan_build_environment(id, &|_| {});
            let snapshot = result.environment;
            println!(
                "{:?} status={:?} duration={}ms problems={:?}",
                id, snapshot.status, result.scan_duration_ms, snapshot.problems
            );
            for path in &snapshot.paths {
                println!(
                    "  path {:?} {:?} {} bytes={:?} skipped={}",
                    path.kind, path.size.status, path.path, path.size.bytes, path.size.skipped
                );
            }
            for inventory in &snapshot.inventories {
                println!(
                    "  inventory {} entries={} partial={} message={:?}",
                    inventory.label,
                    inventory.entries.len(),
                    inventory.partial,
                    inventory.message
                );
                for entry in inventory.entries.iter().take(5) {
                    println!(
                        "    entry {} bytes={:?} detail={:?}",
                        entry.name, entry.size.bytes, entry.detail
                    );
                }
            }
        }
    }

    #[test]
    fn simulator_json_marks_available_and_unavailable_devices() {
        let inventory = parse_simulator_inventory(
            r#"{"devices":{"com.apple.CoreSimulator.SimRuntime.iOS-26-3":[
                {"name":"Old","state":"Shutdown","isAvailable":false,"availabilityError":"runtime profile not found","dataPath":"/old"},
                {"name":"New","state":"Booted","isAvailable":true,"dataPath":"/new"}
            ]}}"#,
        )
        .unwrap();

        assert_eq!(inventory.entries.len(), 2);
        assert!(inventory
            .entries
            .iter()
            .find(|entry| entry.name == "Old")
            .unwrap()
            .detail
            .as_deref()
            .unwrap_or_default()
            .contains("不可用"));
        assert!(!inventory
            .entries
            .iter()
            .find(|entry| entry.name == "New")
            .unwrap()
            .detail
            .as_deref()
            .unwrap_or_default()
            .contains("不可用"));
    }
}
