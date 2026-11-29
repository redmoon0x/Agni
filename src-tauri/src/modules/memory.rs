//! Reads a workspace's agent memory files so an agent can ask for them.
//!
//! Agni does not inject memory into prompts. Each harness loads its own
//! `AGENTS.md` / `CLAUDE.md` its own way, and silently splicing extra text into a
//! user's prompt is exactly the kind of surprise this app avoids. Instead this
//! exposes what is on disk, and the `agni_read_memory` bridge tool hands it to the
//! agent that asks.
//!
//! Read-only, bounded, and inside the authorized workspace root.

use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::modules::workspace::WorkspaceRegistry;

/// The files the AGENTS.md / CLAUDE.md convention uses, in the order a reader
/// would expect them. `AGNI.md` is Agni's own name for the same idea.
const MEMORY_FILES: [&str; 5] = [
    "AGNI.md",
    "AGENTS.md",
    "CLAUDE.md",
    ".cursorrules",
    ".github/copilot-instructions.md",
];

/// A per-file cap. Memory files are read into a prompt, so one runaway file must
/// not consume the context window on its own.
const MAX_FILE_BYTES: u64 = 64 * 1024;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryFile {
    /// Path relative to the workspace root.
    pub path: String,
    pub bytes: u64,
    /// True when the file was longer than the cap and got cut.
    pub truncated: bool,
    pub content: String,
}

/// List and read the memory files that exist in a workspace.
#[tauri::command]
pub fn workspace_memory(
    root: String,
    registry: tauri::State<'_, WorkspaceRegistry>,
) -> Result<Vec<MemoryFile>, String> {
    let canonical_root = std::fs::canonicalize(&root)
        .map_err(|e| format!("workspace root is not accessible: {e}"))?;
    if !registry.is_authorized(&canonical_root) {
        return Err("workspace is not authorized".into());
    }
    Ok(read_memory(&canonical_root))
}

/// Split out from the command so it can be tested without a Tauri state handle.
fn read_memory(root: &Path) -> Vec<MemoryFile> {
    let mut found = Vec::new();
    for relative in MEMORY_FILES {
        let path = root.join(relative);
        let Ok(meta) = std::fs::metadata(&path) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        let truncated = meta.len() > MAX_FILE_BYTES;
        let bytes = read_capped(&path);
        let Ok(text) = String::from_utf8(bytes) else {
            continue; // a binary file is not a memory file
        };
        found.push(MemoryFile {
            path: relative.to_string(),
            bytes: meta.len(),
            truncated,
            content: text,
        });
    }
    found
}

fn read_capped(path: &PathBuf) -> Vec<u8> {
    use std::io::Read;
    let Ok(file) = std::fs::File::open(path) else {
        return Vec::new();
    };
    let mut buffer = Vec::new();
    let _ = file.take(MAX_FILE_BYTES).read_to_end(&mut buffer);
    buffer
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_conventional_files_in_order() {
        let dir = tempfile::tempdir().expect("temp dir");
        std::fs::write(dir.path().join("AGENTS.md"), "agents").expect("write");
        std::fs::write(dir.path().join("CLAUDE.md"), "claude").expect("write");

        let found = read_memory(dir.path());
        let paths: Vec<&str> = found.iter().map(|file| file.path.as_str()).collect();
        // AGENTS.md comes before CLAUDE.md because that is the order in the list.
        assert_eq!(paths, vec!["AGENTS.md", "CLAUDE.md"]);
        assert_eq!(found[0].content, "agents");
    }

    #[test]
    fn reads_nested_copilot_instructions() {
        let dir = tempfile::tempdir().expect("temp dir");
        std::fs::create_dir_all(dir.path().join(".github")).expect("mkdir");
        std::fs::write(dir.path().join(".github/copilot-instructions.md"), "rules").expect("write");
        let found = read_memory(dir.path());
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].content, "rules");
    }

    #[test]
    fn oversized_files_are_truncated_and_flagged() {
        let dir = tempfile::tempdir().expect("temp dir");
        std::fs::write(
            dir.path().join("AGENTS.md"),
            "x".repeat(MAX_FILE_BYTES as usize + 500),
        )
        .expect("write");
        let found = read_memory(dir.path());
        assert_eq!(found.len(), 1);
        assert!(found[0].truncated);
        assert_eq!(found[0].content.len(), MAX_FILE_BYTES as usize);
        assert!(found[0].bytes > MAX_FILE_BYTES);
    }

    #[test]
    fn skips_binary_and_ignores_absent_files() {
        let dir = tempfile::tempdir().expect("temp dir");
        assert!(read_memory(dir.path()).is_empty());
        std::fs::write(dir.path().join("AGENTS.md"), [0u8, 159, 146]).expect("write");
        assert!(read_memory(dir.path()).is_empty());
    }

    #[test]
    fn rejects_an_unauthorized_workspace() {
        let dir = tempfile::tempdir().expect("temp dir");
        let registry = WorkspaceRegistry::default();
        // Nothing was authorized on this registry, so the command must refuse.
        assert!(!registry.is_authorized(dir.path()));
    }
}
