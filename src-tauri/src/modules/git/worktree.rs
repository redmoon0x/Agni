use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::modules::git::errors::{GitError, Result};
use crate::modules::git::process::{ensure_git_available, ensure_success, run_git};
use crate::modules::git::types::DEFAULT_TIMEOUT_SECS;
use crate::modules::git::utils::{authorized_repo_root, display_path};
use crate::modules::workspace::{WorkspaceEnv, WorkspaceRegistry};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeCreateResult {
    pub path: String,
    pub branch: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeStatus {
    pub path: String,
    pub branch: Option<String>,
    pub exists: bool,
    pub dirty: bool,
    pub dirty_count: u32,
    pub ahead: u32,
    pub behind: u32,
    pub merged: bool,
}

/// `<repo>-worktrees/<branch>` next to the checkout, with `/` flattened so a
/// branch like `feat/x` does not nest directories the convention never expects.
pub fn worktree_path_for(repo_root: &Path, branch: &str) -> PathBuf {
    let parent = repo_root.parent().unwrap_or(repo_root);
    let name = repo_root
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("repo");
    let slug = branch.replace(['/', '\\'], "-");
    parent.join(format!("{name}-worktrees")).join(slug)
}

fn validate_branch_name(name: &str) -> Result<()> {
    if name.is_empty()
        || name.len() > 200
        || name.starts_with('-')
        || name.contains('\0')
        || name.contains('\n')
        || name.contains('\r')
        || name.contains("..")
    {
        return Err(GitError::command("worktree", "invalid branch name"));
    }
    Ok(())
}

fn validate_worktree_path(path: &str) -> Result<()> {
    if path.is_empty() || path.contains('\0') || path.contains('\n') || path.contains('\r') {
        return Err(GitError::command("worktree", "invalid worktree path"));
    }
    Ok(())
}

/// Creates a worktree for `branch` at the conventional sibling path. The new
/// root is authorized so later git/fs calls against it pass the registry gate.
pub fn create(
    registry: &WorkspaceRegistry,
    repo_root: &str,
    branch: &str,
    base: Option<&str>,
    attach: bool,
    workspace: &WorkspaceEnv,
) -> Result<WorktreeCreateResult> {
    let repo = authorized_repo_root(registry, repo_root, workspace)?;
    ensure_git_available(&repo.workspace)?;
    validate_branch_name(branch)?;
    if let Some(base) = base {
        validate_branch_name(base)?;
    }

    let target = worktree_path_for(&repo.local_path, branch);
    if target.exists() {
        return Err(GitError::command(
            "worktree create",
            format!("path already exists: {}", target.display()),
        ));
    }

    let mut args: Vec<String> = vec!["worktree".into(), "add".into()];
    if attach {
        args.push(branch.into());
    } else {
        args.push("-b".into());
        args.push(branch.into());
        if let Some(base) = base {
            args.push(base.into());
        }
    }
    args.push(display_path(&target));
    let output = run_git(
        &repo.workspace,
        Some(&repo.git_path),
        args,
        DEFAULT_TIMEOUT_SECS,
    )?;
    ensure_success(&output, "git worktree add failed")?;

    registry.authorize(&target).map_err(GitError::Io)?;

    Ok(WorktreeCreateResult {
        path: display_path(&target),
        branch: branch.to_string(),
    })
}

fn parse_worktree_list(stdout: &str) -> Vec<(String, Option<String>)> {
    let mut out = Vec::new();
    let mut path: Option<String> = None;
    let mut branch: Option<String> = None;
    for line in stdout.lines() {
        if let Some(rest) = line.strip_prefix("worktree ") {
            if let Some(prev) = path.take() {
                out.push((prev, branch.take()));
            }
            path = Some(rest.trim().to_string());
            branch = None;
        } else if let Some(rest) = line.strip_prefix("branch ") {
            branch = Some(
                rest.trim()
                    .strip_prefix("refs/heads/")
                    .unwrap_or(rest.trim())
                    .to_string(),
            );
        }
    }
    if let Some(prev) = path.take() {
        out.push((prev, branch));
    }
    out
}

fn count_porcelain(output: &crate::modules::git::types::GitOutput) -> u32 {
    String::from_utf8_lossy(&output.stdout)
        .lines()
        .filter(|line| !line.trim().is_empty())
        .count() as u32
}

/// Reports existence, dirtiness, and merge state for one worktree path.
pub fn status(
    registry: &WorkspaceRegistry,
    repo_root: &str,
    worktree_path: &str,
    workspace: &WorkspaceEnv,
) -> Result<WorktreeStatus> {
    let repo = authorized_repo_root(registry, repo_root, workspace)?;
    ensure_git_available(&repo.workspace)?;
    validate_worktree_path(worktree_path)?;

    let list = run_git(
        &repo.workspace,
        Some(&repo.git_path),
        ["worktree", "list", "--porcelain"],
        DEFAULT_TIMEOUT_SECS,
    )?;
    ensure_success(&list, "git worktree list failed")?;
    let entries = parse_worktree_list(&String::from_utf8_lossy(&list.stdout));
    let wanted = worktree_path.replace('\\', "/");
    let entry = entries
        .into_iter()
        .find(|(p, _)| p.replace('\\', "/") == wanted);

    let Some((path, branch)) = entry else {
        return Ok(WorktreeStatus {
            path: worktree_path.to_string(),
            branch: None,
            exists: false,
            dirty: false,
            dirty_count: 0,
            ahead: 0,
            behind: 0,
            merged: false,
        });
    };

    let local = PathBuf::from(&path);
    let mut dirty_count = 0;
    if local.is_dir() {
        if let Ok(out) = run_git(
            &repo.workspace,
            Some(&path),
            ["status", "--porcelain"],
            DEFAULT_TIMEOUT_SECS,
        ) {
            dirty_count = count_porcelain(&out);
        }
    }

    let mut ahead = 0;
    let mut behind = 0;
    let mut merged = false;
    if let Some(branch) = branch.as_deref() {
        if let Ok(out) = run_git(
            &repo.workspace,
            Some(&repo.git_path),
            [
                "rev-list",
                "--left-right",
                "--count",
                &format!("{branch}...{}", "HEAD"),
            ],
            DEFAULT_TIMEOUT_SECS,
        ) {
            let text = String::from_utf8_lossy(&out.stdout);
            let mut parts = text.split_whitespace();
            ahead = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
            behind = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
        }
        let merged_out = run_git(
            &repo.workspace,
            Some(&repo.git_path),
            ["branch", "--merged", "HEAD", "--format=%(refname:short)"],
            DEFAULT_TIMEOUT_SECS,
        );
        if let Ok(out) = merged_out {
            merged = String::from_utf8_lossy(&out.stdout)
                .lines()
                .map(str::trim)
                .any(|line| line == branch);
        }
    }

    Ok(WorktreeStatus {
        path,
        branch,
        exists: true,
        dirty: dirty_count > 0,
        dirty_count,
        ahead,
        behind,
        merged,
    })
}

/// Removes an existing worktree without `--force`. Refuses a dirty checkout.
/// Deletes the branch only when `git branch -d` (merged-only) accepts it.
pub fn remove(
    registry: &WorkspaceRegistry,
    repo_root: &str,
    worktree_path: &str,
    delete_branch: bool,
    workspace: &WorkspaceEnv,
) -> Result<()> {
    let repo = authorized_repo_root(registry, repo_root, workspace)?;
    ensure_git_available(&repo.workspace)?;
    validate_worktree_path(worktree_path)?;

    let status = status(registry, repo_root, worktree_path, workspace)?;
    if !status.exists {
        return Err(GitError::command(
            "worktree remove",
            "worktree missing; prune instead",
        ));
    }
    if status.dirty {
        return Err(GitError::command(
            "worktree remove",
            format!(
                "refusing to remove a dirty worktree ({} uncommitted change(s))",
                status.dirty_count
            ),
        ));
    }

    let output = run_git(
        &repo.workspace,
        Some(&repo.git_path),
        ["worktree", "remove", &status.path],
        DEFAULT_TIMEOUT_SECS,
    )?;
    ensure_success(&output, "git worktree remove failed")?;

    if delete_branch {
        if let Some(branch) = status.branch.as_deref() {
            // `-d` refuses unmerged branches; never escalate to `-D`.
            let _ = run_git(
                &repo.workspace,
                Some(&repo.git_path),
                ["branch", "-d", branch],
                DEFAULT_TIMEOUT_SECS,
            );
        }
    }

    Ok(())
}

pub fn prune(
    registry: &WorkspaceRegistry,
    repo_root: &str,
    workspace: &WorkspaceEnv,
) -> Result<()> {
    let repo = authorized_repo_root(registry, repo_root, workspace)?;
    ensure_git_available(&repo.workspace)?;
    let output = run_git(
        &repo.workspace,
        Some(&repo.git_path),
        ["worktree", "prune"],
        DEFAULT_TIMEOUT_SECS,
    )?;
    ensure_success(&output, "git worktree prune failed")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn worktree_path_flattens_slashes() {
        let p = worktree_path_for(Path::new("/work/app"), "feat/login");
        assert!(p.ends_with("app-worktrees/feat-login"), "got {p:?}");
    }

    #[test]
    fn worktree_path_sits_beside_the_checkout() {
        let p = worktree_path_for(Path::new("/work/app"), "main");
        assert_eq!(p, Path::new("/work/app-worktrees/main"));
    }

    #[test]
    fn branch_validation_rejects_traversal_and_flags() {
        assert!(validate_branch_name("feat/login").is_ok());
        assert!(validate_branch_name("-evil").is_err());
        assert!(validate_branch_name("a..b").is_err());
        assert!(validate_branch_name("").is_err());
    }

    #[test]
    fn parses_worktree_list() {
        let stdout = "worktree /work/app\nHEAD abc123\nbranch refs/heads/main\n\nworktree /work/app-worktrees/feat\nHEAD def456\nbranch refs/heads/feat\n";
        let entries = parse_worktree_list(stdout);
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[1].0, "/work/app-worktrees/feat");
        assert_eq!(entries[1].1.as_deref(), Some("feat"));
    }

    /// Exercises the real git binary and disk layout. Ignored by default: it
    /// needs `git` on PATH and writes outside the repository.
    #[test]
    #[ignore]
    fn creates_reports_and_removes_a_real_worktree() {
        let mut repo = std::env::temp_dir();
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        repo.push(format!("agni-worktree-{nanos}-{}", std::process::id()));
        std::fs::create_dir_all(&repo).expect("create repo dir");

        let git = |args: &[&str]| {
            let status = std::process::Command::new("git")
                .args(args)
                .current_dir(&repo)
                .status()
                .expect("run git");
            assert!(status.success(), "git {args:?} failed");
        };
        git(&["init", "-q", "-b", "main"]);
        git(&["config", "user.email", "agni@example.invalid"]);
        git(&["config", "user.name", "Agni Test"]);
        std::fs::write(repo.join("README.md"), "seed\n").expect("write");
        git(&["add", "."]);
        git(&["commit", "-q", "-m", "seed"]);

        let registry = WorkspaceRegistry::default();
        registry.authorize(&repo).expect("authorize");
        let root = display_path(&repo);

        let created = create(
            &registry,
            &root,
            "feat/test",
            None,
            false,
            &WorkspaceEnv::Local,
        )
        .expect("create worktree");
        assert_eq!(created.branch, "feat/test");
        assert!(Path::new(&created.path).is_dir());

        let status = status(&registry, &root, &created.path, &WorkspaceEnv::Local).expect("status");
        assert!(status.exists);
        assert!(!status.dirty);
        assert_eq!(status.dirty_count, 0);

        let dirty = create(
            &registry,
            &root,
            "dirty",
            None,
            false,
            &WorkspaceEnv::Local,
        )
        .expect("create dirty worktree");
        std::fs::write(Path::new(&dirty.path).join("junk.txt"), "x").expect("write");
        let removed = remove(&registry, &root, &dirty.path, false, &WorkspaceEnv::Local);
        assert!(removed.is_err(), "a dirty worktree must not be removed");

        std::fs::remove_file(Path::new(&dirty.path).join("junk.txt")).expect("clean");
        remove(&registry, &root, &dirty.path, false, &WorkspaceEnv::Local)
            .expect("remove worktree");
        assert!(!Path::new(&dirty.path).is_dir());

        let siblings = worktree_path_for(&repo, "anything");
        if let Some(dir) = siblings.parent() {
            let _ = std::fs::remove_dir_all(dir);
        }
        let _ = std::fs::remove_dir_all(&repo);
    }
}
