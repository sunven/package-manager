use std::{
    fs,
    io,
    path::{Path, PathBuf},
};

#[derive(Debug)]
pub(crate) enum ReadError {
    NotRegularFile,
    TooLarge,
    Metadata,
    Utf8,
}

// A text file observation used to reject writes after content, identity, or permissions change.
#[derive(Clone)]
pub(crate) struct ObservedFile {
    pub path: PathBuf,
    pub text: Option<String>,
    permissions: Option<fs::Permissions>,
    identity: Option<(u64, u64)>,
}

impl ObservedFile {
    pub fn read(path: &Path) -> Result<Self, ReadError> {
        let metadata = match fs::symlink_metadata(path) {
            Ok(meta) if meta.is_file() && !meta.file_type().is_symlink() => Some(meta),
            Ok(_) => return Err(ReadError::NotRegularFile),
            Err(error) if error.kind() == io::ErrorKind::NotFound => None,
            Err(_) => return Err(ReadError::Metadata),
        };
        if metadata
            .as_ref()
            .is_some_and(|meta| meta.len() > 4 * 1024 * 1024)
        {
            return Err(ReadError::TooLarge);
        }
        let text = metadata
            .as_ref()
            .map(|_| fs::read_to_string(path).map_err(|_| ReadError::Utf8))
            .transpose()?;
        Ok(Self {
            path: path.into(),
            text,
            identity: metadata.as_ref().map(identity),
            permissions: metadata.map(|meta| meta.permissions()),
        })
    }

    pub fn unchanged(&self) -> bool {
        Self::read(&self.path).is_ok_and(|next| {
            next.text == self.text
                && next.identity == self.identity
                && next.permissions == self.permissions
        })
    }
}

fn identity(metadata: &fs::Metadata) -> (u64, u64) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        (metadata.dev(), metadata.ino())
    }
    #[cfg(not(unix))]
    {
        (metadata.len(), 0)
    }
}

#[cfg(test)]
mod tests {
    use super::{ObservedFile, ReadError};
    use std::fs;

    #[cfg(unix)]
    #[test]
    fn symlink_replacement_is_rejected_without_touching_its_target() {
        use std::os::unix::fs::symlink;
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("hooks.json");
        fs::write(&path, "original").unwrap();
        let observed = ObservedFile::read(&path).unwrap();
        let target = directory.path().join("target.json");
        fs::write(&target, "external").unwrap();
        fs::remove_file(&path).unwrap();
        symlink(&target, &path).unwrap();

        assert!(matches!(
            ObservedFile::read(&path),
            Err(ReadError::NotRegularFile)
        ));
        assert!(!observed.unchanged());
        assert_eq!(fs::read_link(&path).unwrap(), target);
        assert_eq!(
            ObservedFile::read(&target).unwrap().text.as_deref(),
            Some("external")
        );
    }

    #[test]
    fn external_edits_invalidate_observation() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("hooks.json");
        fs::write(&path, "original").unwrap();
        let observed = ObservedFile::read(&path).unwrap();
        fs::write(&path, "external").unwrap();

        assert!(!observed.unchanged());
        assert_eq!(
            ObservedFile::read(&path).unwrap().text.as_deref(),
            Some("external")
        );
    }

    #[cfg(unix)]
    #[test]
    fn same_content_replacement_invalidates_observation() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("hooks.json");
        fs::write(&path, "original").unwrap();
        let observed = ObservedFile::read(&path).unwrap();
        let replacement = directory.path().join("replacement.json");
        fs::write(&replacement, "original").unwrap();
        fs::set_permissions(&replacement, fs::metadata(&path).unwrap().permissions()).unwrap();
        fs::rename(&replacement, &path).unwrap();

        assert!(!observed.unchanged());
        assert_eq!(
            ObservedFile::read(&path).unwrap().text.as_deref(),
            Some("original")
        );
    }

    #[cfg(unix)]
    #[test]
    fn permission_changes_invalidate_observation_and_are_preserved() {
        use std::os::unix::fs::PermissionsExt;
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("hooks.json");
        fs::write(&path, "original").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).unwrap();
        let observed = ObservedFile::read(&path).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o640)).unwrap();

        assert!(!observed.unchanged());
        assert_eq!(
            fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o640
        );
        assert_eq!(
            ObservedFile::read(&path).unwrap().text.as_deref(),
            Some("original")
        );
    }

    #[test]
    fn file_created_after_a_missing_observation_is_not_overwritten() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("hooks.json");
        let missing = ObservedFile::read(&path).unwrap();
        fs::write(&path, "external").unwrap();

        assert!(!missing.unchanged());
        assert_eq!(
            ObservedFile::read(&path).unwrap().text.as_deref(),
            Some("external")
        );
    }

    #[test]
    fn directory_replacement_is_rejected_and_preserved() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("hooks.json");
        fs::write(&path, "original").unwrap();
        let observed = ObservedFile::read(&path).unwrap();
        fs::remove_file(&path).unwrap();
        fs::create_dir(&path).unwrap();

        assert!(matches!(
            ObservedFile::read(&path),
            Err(ReadError::NotRegularFile)
        ));
        assert!(!observed.unchanged());
        assert!(path.is_dir());
    }

    #[test]
    fn files_larger_than_four_mib_are_rejected() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("hooks.json");
        let mut text = "x".repeat(4 * 1024 * 1024);
        fs::write(&path, &text).unwrap();
        let observed = ObservedFile::read(&path).unwrap();
        assert_eq!(observed.text.as_deref(), Some(text.as_str()));

        text.push('x');
        fs::write(&path, &text).unwrap();
        assert!(matches!(
            ObservedFile::read(&path),
            Err(ReadError::TooLarge)
        ));
        assert!(!observed.unchanged());
        assert_eq!(fs::read_to_string(&path).unwrap(), text);
    }

    #[test]
    fn invalid_utf8_is_rejected() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("hooks.json");
        fs::write(&path, [0xff]).unwrap();

        assert!(matches!(ObservedFile::read(&path), Err(ReadError::Utf8)));
    }
}
