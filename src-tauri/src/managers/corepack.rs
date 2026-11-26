//! Corepack has no global package list. Its only observable object is the
//! distribution cache under `<corepack home>/v1`, and its only cleanup is the
//! official `corepack cache clean`. See docs/adr/0041-*.md.

use super::scan_support::{empty_snapshot, finish, home_dir, path_scope_key, trimmed};
use crate::command::{envelope, run_command, run_recorded_command};
use crate::disk_usage::path_info;
use crate::types::{
    CommandFailure, CommandRun, ManagerId, ManagerSnapshot, ManagerStatus, PathKind,
};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// The only directory this app observes for Corepack.
///
/// Corepack resolves its own home from `COREPACK_HOME` / `XDG_CACHE_HOME`, but a
/// GUI launch inherits neither: `app_environment::initialize` imports PATH and
/// nothing else, for every manager. Reading those variables here would report a
/// directory that `corepack cache clean` (spawned with the same environment)
/// cannot see, so the app deliberately mirrors the default layout only. A
/// custom home is a documented non-goal, not a silent guess. See ADR-0041.
fn corepack_cache_home(home: Option<&Path>) -> Option<PathBuf> {
    home.map(|home| home.join(".cache").join("node").join("corepack"))
}

pub(super) fn scan_corepack() -> ManagerSnapshot {
    scan_corepack_with_runner_and_home(&run_command, corepack_cache_home(home_dir().as_deref()))
}

fn scan_corepack_with_runner_and_home<F>(runner: &F, cache_home: Option<PathBuf>) -> ManagerSnapshot
where
    F: Fn(&str, &[&str], Duration) -> Result<CommandRun, CommandFailure>,
{
    let mut snapshot = empty_snapshot(ManagerId::Corepack, "Corepack");

    // Fail closed: if the CLI is not on the imported PATH there is nothing to
    // delegate cleanup to. `finish` turns a MissingBinary probe into `Missing`,
    // which the path panel uses to disable the cleanup affordance.
    let version_run = match run_recorded_command(
        &mut snapshot,
        runner,
        "corepack",
        &["--version"],
        5,
        "Corepack version probe failed",
    ) {
        Some(run) => run,
        None => return finish(snapshot),
    };
    snapshot.version = Some(trimmed(version_run.stdout));

    // "Unsupported" denies only an equivalent global package list. It does not
    // deny the cache path, its measurement, or the cleanup plan — the same shape
    // Yarn 2+ uses.
    snapshot.status = ManagerStatus::Unsupported;
    snapshot.unsupported_reason =
        Some("Corepack 不提供等价的全局软件包清单；仅观察分发缓存并提供清理。".to_string());

    if let Some(home) = cache_home {
        // `corepack cache clean` removes exactly <home>/v1, not the whole home:
        // lastKnownGood.json and anything else outside v1 survive. See ADR-0041.
        let cache = home.join("v1");
        snapshot.paths.push(path_info(
            "Corepack cache",
            PathKind::CorepackCache,
            cache.display().to_string(),
        ));
        snapshot.scope_key = path_scope_key(&snapshot, &[PathKind::CorepackCache], None);
    }

    snapshot
        .commands
        .push(envelope("corepack", &["cache", "clean"], 0));
    finish(snapshot)
}

#[cfg(test)]
mod tests {
    use super::super::test_support::fake_run;
    use super::{corepack_cache_home, scan_corepack_with_runner_and_home};
    use crate::types::{
        CommandFailure, CommandRun, FailureKind, ManagerId, ManagerStatus, PathKind,
    };
    use std::path::{Path, PathBuf};
    use std::time::Duration;

    fn version_runner(
        program: &str,
        args: &[&str],
        timeout: Duration,
    ) -> Result<CommandRun, CommandFailure> {
        assert_eq!(program, "corepack");
        match args {
            ["--version"] => Ok(fake_run(program, args, timeout, "0.34.6\n")),
            _ => panic!("unexpected command: {program} {args:?}"),
        }
    }

    fn home() -> Option<PathBuf> {
        Some(PathBuf::from("/Users/sunven/.cache/node/corepack"))
    }

    #[test]
    fn cache_home_uses_the_default_layout_only() {
        assert_eq!(
            corepack_cache_home(Some(Path::new("/Users/sunven"))),
            Some(PathBuf::from("/Users/sunven/.cache/node/corepack"))
        );
        assert_eq!(corepack_cache_home(None), None);
    }

    #[test]
    fn scan_is_unsupported_but_still_offers_the_cache_path() {
        let snapshot = scan_corepack_with_runner_and_home(&version_runner, home());

        assert_eq!(snapshot.id, ManagerId::Corepack);
        assert_eq!(snapshot.status, ManagerStatus::Unsupported);
        assert_eq!(snapshot.version.as_deref(), Some("0.34.6"));
        assert!(snapshot.packages.is_empty());
        assert_eq!(snapshot.paths.len(), 1);
        assert_eq!(snapshot.paths[0].kind, PathKind::CorepackCache);
        assert_eq!(
            snapshot.paths[0].path,
            "/Users/sunven/.cache/node/corepack/v1"
        );
        assert_eq!(
            snapshot.scope_key.as_deref(),
            Some(r#"["Corepack",["/Users/sunven/.cache/node/corepack/v1"],null]"#)
        );
        assert!(snapshot
            .commands
            .iter()
            .any(|command| command.preview == "corepack cache clean"));
    }

    #[test]
    fn a_missing_corepack_binary_disables_cleanup() {
        let missing = |program: &str,
                       _args: &[&str],
                       _timeout: Duration|
         -> Result<CommandRun, CommandFailure> {
            Err(CommandFailure {
                kind: FailureKind::MissingBinary,
                message: format!("{program} is not installed or is not on PATH"),
                command: None,
                stdout: String::new(),
                stderr: String::new(),
            })
        };

        let snapshot = scan_corepack_with_runner_and_home(&missing, home());

        assert_eq!(snapshot.status, ManagerStatus::Missing);
        assert!(snapshot.paths.is_empty());
        assert!(snapshot.unsupported_reason.is_none());
    }

    #[test]
    fn a_missing_home_never_produces_a_relative_cache_path() {
        let snapshot = scan_corepack_with_runner_and_home(&version_runner, None);

        assert_eq!(snapshot.status, ManagerStatus::Unsupported);
        assert!(snapshot.paths.is_empty());
        assert!(snapshot.scope_key.is_none());
    }
}
