//! Reads many saved conversations at once, and each one again only after it changed.

use std::collections::HashMap;
use std::fs;
use std::io::BufRead;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::SystemTime;

use serde::de::IgnoredAny;
use serde::{Deserialize, Deserializer};

pub(super) const READ_BUFFER_BYTES: usize = 256 * 1024;

/// Enough to keep a disk busy without taking the computer over.
const READERS: usize = 4;

/// Reads one line into `line`, replacing what was there. False at the end of the file.
pub(super) fn next_line(reader: &mut impl BufRead, line: &mut Vec<u8>) -> bool {
    line.clear();
    reader
        .read_until(b'\n', line)
        .is_ok_and(|length| length > 0)
}

/// Text, or nothing when the field holds anything else. A long value of another kind is not kept.
#[derive(Default)]
pub(super) struct TextField(Option<String>);

impl TextField {
    pub(super) fn text(self) -> Option<String> {
        self.0.filter(|value| !value.trim().is_empty())
    }
}

impl<'de> Deserialize<'de> for TextField {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Field {
            Text(String),
            Other(IgnoredAny),
        }
        Ok(Self(match Field::deserialize(deserializer)? {
            Field::Text(value) => Some(value),
            Field::Other(_) => None,
        }))
    }
}

struct Seen<T> {
    size: u64,
    modified: SystemTime,
    value: T,
}

/// What was read from each file, as long as its size and time stay the same.
pub(super) struct TranscriptCache<T>(Mutex<Option<HashMap<PathBuf, Seen<T>>>>);

impl<T: Clone + Send> TranscriptCache<T> {
    pub(super) const fn new() -> Self {
        Self(Mutex::new(None))
    }

    /// One value per path that `parse` could read, in the order of the paths.
    pub(super) fn read_all(
        &self,
        paths: &[PathBuf],
        parse: impl Fn(&Path) -> Option<T> + Sync,
    ) -> Vec<T> {
        let next = AtomicUsize::new(0);
        let results = Mutex::new(Vec::with_capacity(paths.len()));
        thread::scope(|scope| {
            for _ in 0..READERS.min(paths.len()) {
                scope.spawn(|| loop {
                    let index = next.fetch_add(1, Ordering::Relaxed);
                    let Some(path) = paths.get(index) else { break };
                    if let Some(value) = self.read(path, &parse) {
                        if let Ok(mut results) = results.lock() {
                            results.push((index, value));
                        }
                    }
                });
            }
        });
        let mut results = results.into_inner().unwrap_or_default();
        results.sort_by_key(|(index, _)| *index);
        results.into_iter().map(|(_, value)| value).collect()
    }

    fn read(&self, path: &Path, parse: impl Fn(&Path) -> Option<T>) -> Option<T> {
        // Taken before reading: a file that grows meanwhile is then read again next time.
        let stamp = fs::metadata(path)
            .and_then(|metadata| Ok((metadata.len(), metadata.modified()?)))
            .ok();
        if let Some((size, modified)) = stamp {
            let cache = self.0.lock().ok()?;
            if let Some(seen) = cache.as_ref().and_then(|files| files.get(path)) {
                if seen.size == size && seen.modified == modified {
                    return Some(seen.value.clone());
                }
            }
        }
        let value = parse(path)?;
        if let (Some((size, modified)), Ok(mut cache)) = (stamp, self.0.lock()) {
            cache.get_or_insert_with(HashMap::new).insert(
                path.to_owned(),
                Seen {
                    size,
                    modified,
                    value: value.clone(),
                },
            );
        }
        Some(value)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_each_file_once_until_it_changes() {
        let folder = std::env::temp_dir().join(format!("termexo-cache-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        let paths = (0..9)
            .map(|index| folder.join(format!("{index}.jsonl")))
            .collect::<Vec<_>>();
        for (index, path) in paths.iter().enumerate() {
            fs::write(path, format!("text {index}")).unwrap();
        }
        let cache = TranscriptCache::new();
        let reads = AtomicUsize::new(0);
        let read_all = || {
            cache.read_all(&paths, |path| {
                reads.fetch_add(1, Ordering::Relaxed);
                fs::read_to_string(path).ok()
            })
        };

        let first = read_all();
        assert_eq!(first.len(), 9);
        assert_eq!(first[4], "text 4");
        assert_eq!(read_all(), first);
        assert_eq!(reads.load(Ordering::Relaxed), 9);

        fs::write(&paths[4], "text 4 and more").unwrap();
        fs::remove_file(&paths[8]).unwrap();
        let after = read_all();
        assert_eq!(after.len(), 8);
        assert_eq!(after[4], "text 4 and more");
        fs::remove_dir_all(folder).unwrap();
    }
}
