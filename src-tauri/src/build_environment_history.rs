use crate::manager_history::ArchivedPath;
use crate::types::BuildEnvironmentId;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::{SystemTime, UNIX_EPOCH};

const SNAPSHOT_LIMIT: usize = 20;
static SEQUENCE: AtomicU64 = AtomicU64::new(0);

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn next_id() -> String {
    format!(
        "{}-{}-{}",
        now(),
        std::process::id(),
        SEQUENCE.fetch_add(1, Ordering::Relaxed)
    )
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ArchivedBuildEnvironmentInventory {
    pub id: String,
    pub label: String,
    pub entry_count: usize,
    pub bytes: Option<u64>,
    pub complete: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BuildEnvironmentSnapshotDraft {
    pub build_environment_id: BuildEnvironmentId,
    pub status: String,
    pub scope_key: Option<String>,
    pub complete: bool,
    pub paths: Vec<ArchivedPath>,
    pub inventories: Vec<ArchivedBuildEnvironmentInventory>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ArchivedBuildEnvironmentSnapshot {
    pub id: String,
    pub captured_at: u64,
    #[serde(flatten)]
    pub observation: BuildEnvironmentSnapshotDraft,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct History {
    pub snapshots: Vec<ArchivedBuildEnvironmentSnapshot>,
    pub warnings: Vec<String>,
}

#[derive(Serialize, Deserialize)]
struct Document {
    version: u8,
    items: Vec<ArchivedBuildEnvironmentSnapshot>,
}

#[derive(Clone)]
pub(crate) struct HistoryState {
    directory: PathBuf,
    lock: Arc<Mutex<()>>,
}

impl HistoryState {
    pub fn new(directory: PathBuf) -> Self {
        Self {
            directory,
            lock: Arc::new(Mutex::new(())),
        }
    }

    fn snapshots_path(&self, environment: BuildEnvironmentId) -> PathBuf {
        self.directory
            .join(format!("snapshots-BuildEnvironment-{environment:?}.json"))
    }

    pub fn save(
        &self,
        draft: BuildEnvironmentSnapshotDraft,
    ) -> Result<ArchivedBuildEnvironmentSnapshot, String> {
        let _guard = self.lock.lock().map_err(|_| "历史存储暂不可用")?;
        let path = self.snapshots_path(draft.build_environment_id);
        let mut records: Vec<ArchivedBuildEnvironmentSnapshot> = read(&path)?;
        let snapshot = ArchivedBuildEnvironmentSnapshot {
            id: next_id(),
            captured_at: now(),
            observation: draft,
        };
        records.insert(0, snapshot.clone());
        records.truncate(SNAPSHOT_LIMIT);
        write(&path, &records)?;
        Ok(snapshot)
    }

    pub fn list(&self, environment: BuildEnvironmentId) -> History {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut warnings = Vec::new();
        let snapshots = read(&self.snapshots_path(environment)).unwrap_or_else(|error| {
            warnings.push(error);
            Vec::new()
        });
        History {
            snapshots,
            warnings,
        }
    }
}

fn read(path: &Path) -> Result<Vec<ArchivedBuildEnvironmentSnapshot>, String> {
    let raw = match fs::read(path) {
        Ok(raw) => raw,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => {
            return Err(format!(
                "构建环境历史文件无法读取（{}）：{error}",
                path.display()
            ))
        }
    };
    let document: Document = serde_json::from_slice(&raw).map_err(|error| {
        format!(
            "构建环境历史文件无法识别，原文件已保留（{}）：{error}",
            path.display()
        )
    })?;
    if document.version != 1 {
        return Err(format!(
            "构建环境历史格式版本未支持，原文件已保留：{}",
            path.display()
        ));
    }
    Ok(document.items)
}

fn write(path: &Path, items: &[ArchivedBuildEnvironmentSnapshot]) -> Result<(), String> {
    let parent = path.parent().ok_or("构建环境历史目录不可用")?;
    fs::create_dir_all(parent).map_err(|error| format!("无法创建构建环境历史目录：{error}"))?;
    let mut temporary = tempfile::NamedTempFile::new_in(parent)
        .map_err(|error| format!("无法保存构建环境历史：{error}"))?;
    serde_json::to_writer(
        &mut temporary,
        &Document {
            version: 1,
            items: items.to_vec(),
        },
    )
    .map_err(|error| format!("无法编码构建环境历史：{error}"))?;
    temporary
        .flush()
        .and_then(|_| temporary.as_file().sync_all())
        .map_err(|error| format!("无法保存构建环境历史：{error}"))?;
    temporary
        .persist(path)
        .map_err(|error| format!("无法发布构建环境历史：{error}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn draft(environment: BuildEnvironmentId) -> BuildEnvironmentSnapshotDraft {
        BuildEnvironmentSnapshotDraft {
            build_environment_id: environment,
            status: "Ready".into(),
            scope_key: Some("root".into()),
            complete: true,
            paths: Vec::new(),
            inventories: Vec::new(),
            message: None,
        }
    }

    #[test]
    fn keeps_the_latest_twenty_per_environment_across_restart() {
        let dir = tempfile::tempdir().unwrap();
        let store = HistoryState::new(dir.path().into());
        for _ in 0..22 {
            store.save(draft(BuildEnvironmentId::Gradle)).unwrap();
        }
        let newest = store.save(draft(BuildEnvironmentId::Gradle)).unwrap();
        store.save(draft(BuildEnvironmentId::Xcode)).unwrap();

        let reopened = HistoryState::new(dir.path().into());
        assert_eq!(
            reopened.list(BuildEnvironmentId::Gradle).snapshots.len(),
            20
        );
        assert_eq!(
            reopened.list(BuildEnvironmentId::Gradle).snapshots[0].id,
            newest.id
        );
        assert_eq!(reopened.list(BuildEnvironmentId::Xcode).snapshots.len(), 1);
    }

    #[test]
    fn corruption_and_future_versions_are_not_overwritten() {
        let dir = tempfile::tempdir().unwrap();
        let store = HistoryState::new(dir.path().into());
        for raw in ["invalid", "{\"version\":9,\"items\":[]}"] {
            fs::write(store.snapshots_path(BuildEnvironmentId::Xcode), raw).unwrap();
            assert!(store.save(draft(BuildEnvironmentId::Xcode)).is_err());
            assert_eq!(
                fs::read_to_string(store.snapshots_path(BuildEnvironmentId::Xcode)).unwrap(),
                raw
            );
            assert_eq!(store.list(BuildEnvironmentId::Xcode).warnings.len(), 1);
        }
    }
}
