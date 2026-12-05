//! Recording title sources and rename safety. See
//! `docs/recording-titles.md`.

use super::{Storage, sanitize_title};
use crate::models::{RecordingItem, RecordingOrigin, TitleChange, TitleSource};
use anyhow::{Context, Result, bail};
use rusqlite::{Connection, OptionalExtension, params};
use std::path::{Path, PathBuf};

const ACTIVE_TRANSCRIPTION_STATUSES: &str = "('queued', 'preparing', 'transcribing')";
const DEFAULT_TITLE_SUFFIX: &str = "_会议录音";

/// Whether a title is Nota's generated capture name,
/// `YYYY-MM-DD_HH-MM_会议录音` with an optional `_n` collision suffix.
pub fn is_default_title(title: &str) -> bool {
    let bytes = title.as_bytes();
    if bytes.len() < 16 {
        return false;
    }
    let shape = b"dddd-dd-dd_dd-dd";
    let stamp_ok = shape
        .iter()
        .zip(bytes)
        .all(|(expected, actual)| match expected {
            b'd' => actual.is_ascii_digit(),
            other => other == actual,
        });
    if !stamp_ok {
        return false;
    }
    let Some(rest) = title[16..].strip_prefix(DEFAULT_TITLE_SUFFIX) else {
        return false;
    };
    rest.is_empty()
        || rest
            .strip_prefix('_')
            .is_some_and(|suffix| !suffix.is_empty() && suffix.bytes().all(|b| b.is_ascii_digit()))
}

/// The source a newly inserted recording starts with.
pub fn initial_title_source(item: &RecordingItem) -> TitleSource {
    if item.origin == RecordingOrigin::Captured && is_default_title(&item.title) {
        TitleSource::Default
    } else {
        TitleSource::User
    }
}

/// Adds `recordings.title_source`. Existing captured recordings that still
/// carry the generated capture name become `default`; all others stay `user`.
pub(super) fn ensure_recording_title_source_column(connection: &Connection) -> Result<()> {
    let has_column = connection
        .prepare("PRAGMA table_info(recordings)")?
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<rusqlite::Result<Vec<_>>>()?
        .iter()
        .any(|column| column == "title_source");
    if has_column {
        return Ok(());
    }
    connection.execute_batch("BEGIN IMMEDIATE;")?;
    let migrated = (|| -> Result<()> {
        connection.execute(
            "ALTER TABLE recordings ADD COLUMN title_source TEXT NOT NULL DEFAULT 'user'",
            [],
        )?;
        let captured = connection
            .prepare("SELECT id, title FROM recordings WHERE origin = 'captured'")?
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        for (id, title) in captured {
            if is_default_title(&title) {
                connection.execute(
                    "UPDATE recordings SET title_source = 'default' WHERE id = ?1",
                    [id],
                )?;
            }
        }
        connection.execute_batch("COMMIT;")?;
        Ok(())
    })();
    if migrated.is_err() {
        let _ = connection.execute_batch("ROLLBACK;");
    }
    migrated.context("无法为录音添加标题来源")
}

fn same_file_name(left: &Path, right: &Path) -> bool {
    left.to_string_lossy().to_lowercase() == right.to_string_lossy().to_lowercase()
}

/// What to do when the requested file name is already taken.
#[derive(Clone, Copy, PartialEq, Eq)]
enum OnConflict {
    Reject,
    AddSuffix,
}

impl Storage {
    pub fn recording_title_source(&self, id: &str) -> Result<TitleSource> {
        self.connection
            .lock()
            .query_row(
                "SELECT title_source FROM recordings WHERE id = ?1",
                [id],
                |row| row.get::<_, String>(0),
            )
            .map(|value| TitleSource::from_str(&value))
            .context("找不到该录音")
    }

    pub fn recording_is_transcribing(&self, id: &str) -> Result<bool> {
        Ok(self
            .connection
            .lock()
            .query_row(
                &format!(
                    "SELECT 1 FROM transcriptions
                     WHERE recording_id = ?1 AND status IN {ACTIVE_TRANSCRIPTION_STATUSES}"
                ),
                [id],
                |_| Ok(()),
            )
            .optional()?
            .is_some())
    }

    fn path_taken(&self, id: &str, candidate: &Path, current: &Path) -> Result<bool> {
        if same_file_name(candidate, current) {
            return Ok(false);
        }
        if candidate.exists() || candidate.with_extension("ogg.copying").exists() {
            return Ok(true);
        }
        Ok(self
            .connection
            .lock()
            .query_row(
                "SELECT 1 FROM recordings WHERE path = ?1 COLLATE NOCASE AND id != ?2",
                params![candidate.to_string_lossy(), id],
                |_| Ok(()),
            )
            .optional()?
            .is_some())
    }

    fn choose_title_path(
        &self,
        item: &RecordingItem,
        title: &str,
        on_conflict: OnConflict,
    ) -> Result<(String, PathBuf)> {
        let current = PathBuf::from(&item.path);
        let extension = current
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or("ogg")
            .to_owned();
        let path_for = |name: &str| current.with_file_name(format!("{name}.{extension}"));
        let first = path_for(title);
        if !self.path_taken(&item.id, &first, &current)? {
            return Ok((title.to_owned(), first));
        }
        if on_conflict == OnConflict::Reject {
            bail!("已有同名录音“{title}”，请换一个名称");
        }
        for suffix in 2..1_000 {
            let name = sanitize_title(&format!("{title} ({suffix})"))?;
            let candidate = path_for(&name);
            if !self.path_taken(&item.id, &candidate, &current)? {
                return Ok((name, candidate));
            }
        }
        bail!("同名录音过多，无法生成不重复的名称")
    }

    /// Renames the recording file and row together without replacing any
    /// other file, then records where the new title came from.
    fn rename_with_source(
        &self,
        id: &str,
        title: &str,
        source: TitleSource,
        on_conflict: OnConflict,
    ) -> Result<TitleChange> {
        let title = sanitize_title(title)?;
        if self.recording_is_transcribing(id)? {
            bail!("该录音正在转写，请等待转写结束后再重命名");
        }
        let item = self.find_recording(id)?;
        let previous_source = self.recording_title_source(id)?;
        let old_path = PathBuf::from(&item.path);
        let (title, new_path) = self.choose_title_path(&item, &title, on_conflict)?;
        let moved = old_path != new_path;
        if moved {
            crate::ai::move_file_no_replace(&old_path, &new_path)
                .context("无法重命名录音文件，文件可能正被其他程序使用")?;
        }
        let updated = self.connection.lock().execute(
            "UPDATE recordings SET title = ?1, path = ?2, title_source = ?3 WHERE id = ?4",
            params![title, new_path.to_string_lossy(), source.as_str(), id],
        );
        if let Err(error) = updated {
            if moved {
                let _ = crate::ai::move_file_no_replace(&new_path, &old_path);
            }
            return Err(error.into());
        }
        Ok(TitleChange {
            recording: self.find_recording(id)?,
            previous_title: item.title,
            previous_source,
        })
    }

    /// A rename typed by the user. A name taken by another file is rejected.
    pub fn rename_recording(&self, id: &str, title: &str) -> Result<RecordingItem> {
        Ok(self
            .rename_with_source(id, title, TitleSource::User, OnConflict::Reject)?
            .recording)
    }

    /// Applies a generated title. An automatic title applies only while the
    /// current title is still the capture default; `None` means it was
    /// skipped. A taken name gets a numeric suffix.
    pub fn apply_generated_title(
        &self,
        id: &str,
        title: &str,
        automatic: bool,
    ) -> Result<Option<TitleChange>> {
        if automatic
            && (self.recording_title_source(id)? != TitleSource::Default
                || self.recording_is_transcribing(id)?)
        {
            return Ok(None);
        }
        self.rename_with_source(id, title, TitleSource::Ai, OnConflict::AddSuffix)
            .map(Some)
    }

    /// Undoes a title change by restoring the previous title and source.
    pub fn restore_recording_title(
        &self,
        id: &str,
        title: &str,
        source: TitleSource,
    ) -> Result<RecordingItem> {
        Ok(self
            .rename_with_source(id, title, source, OnConflict::Reject)?
            .recording)
    }
}

#[cfg(test)]
mod tests {
    use super::is_default_title;

    #[test]
    fn recognizes_only_generated_capture_names() {
        assert!(is_default_title("2026-11-25_23-16_会议录音"));
        assert!(is_default_title("2026-11-25_23-16_会议录音_2"));
        assert!(!is_default_title("2026-11-25_23-16_会议录音_"));
        assert!(!is_default_title("2026-11-25_23-16_会议录音_2a"));
        assert!(!is_default_title("2026-11-25_23-16_周会"));
        assert!(!is_default_title("2026-11-25 23-16_会议录音"));
        assert!(!is_default_title("Q4 路线评审"));
        assert!(!is_default_title(""));
    }
}
