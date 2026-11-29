import { invoke } from "@tauri-apps/api/core";
import type { WorkspaceEnv } from "@/modules/workspace";

export async function pickFolder(
  title?: string,
  startDir?: string,
): Promise<string | null> {
  return invoke("pick_folder", {
    title: title ?? null,
    startDir: startDir ?? null,
  });
}

export async function pickFile(
  title?: string,
  startDir?: string,
): Promise<string | null> {
  return invoke("pick_file", {
    title: title ?? null,
    startDir: startDir ?? null,
  });
}

export async function workspaceAuthorize(cwd: string): Promise<void> {
  await invoke("workspace_authorize", { path: cwd });
}

export type FolderContextEntry = { path: string; dir: boolean };

/** A bounded, shallow tree for folder context attachments. */
export async function fsFolderContext(
  path: string,
  workspace?: WorkspaceEnv,
): Promise<FolderContextEntry[]> {
  return invoke("fs_folder_context", {
    path,
    workspace: workspace ?? null,
  });
}

export type FsReadResult =
  | { kind: "text"; content: string; size: number }
  | { kind: "binary"; size: number }
  | { kind: "toolarge"; size: number; limit: number };

export async function fsReadFile(
  path: string,
  workspace?: WorkspaceEnv,
): Promise<FsReadResult> {
  return invoke("fs_read_file", { path, workspace: workspace ?? null });
}

export async function fsWriteFile(
  path: string,
  content: string,
  workspace?: WorkspaceEnv,
  source = "design",
): Promise<void> {
  await invoke("fs_write_file", {
    path,
    content,
    workspace: workspace ?? null,
    source,
  });
}

export async function fsCreateDir(
  path: string,
  workspace?: WorkspaceEnv,
): Promise<void> {
  await invoke("fs_create_dir", { path, workspace: workspace ?? null });
}

export async function fsDelete(
  path: string,
  workspace?: WorkspaceEnv,
): Promise<void> {
  await invoke("fs_delete", { path, workspace: workspace ?? null });
}

export type FsDirEntry = {
  name: string;
  kind: "file" | "dir" | "symlink";
  size: number;
  mtime: number;
};

export async function fsReadDir(
  path: string,
  showHidden = false,
  workspace?: WorkspaceEnv,
): Promise<FsDirEntry[]> {
  return invoke("fs_read_dir", {
    path,
    showHidden,
    workspace: workspace ?? null,
  });
}

/** Authorizes a root and returns its canonical form. */
export async function workspaceAuthorizeRoot(
  cwd: string,
  workspace?: WorkspaceEnv,
): Promise<string> {
  return invoke("workspace_authorize", {
    path: cwd,
    workspace: workspace ?? null,
  });
}

/** Drops a root from the authorization set (closing a project). */
export async function workspaceForget(
  cwd: string,
  workspace?: WorkspaceEnv,
): Promise<void> {
  await invoke("workspace_forget", {
    path: cwd,
    workspace: workspace ?? null,
  });
}

export async function workspaceCurrentDir(): Promise<string> {
  return invoke("workspace_current_dir");
}

export async function previewProbe(url: string): Promise<boolean> {
  return invoke("preview_probe", { url });
}

export type GitChangedFile = {
  path: string;
  originalPath: string | null;
  indexStatus: string;
  worktreeStatus: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  statusLabel: string;
  additions: number;
  deletions: number;
};

export type GitDiscardEntry = {
  path: string;
  untracked: boolean;
};

export type GitRepoInfo = {
  repoRoot: string;
  branch: string;
  upstream: string | null;
  isDetached: boolean;
};

export type GitStatusSnapshot = {
  repoRoot: string;
  branch: string;
  upstream: string | null;
  ahead: number;
  behind: number;
  isDetached: boolean;
  truncated: boolean;
  changedFiles: GitChangedFile[];
};

export type GitPanelSnapshot = {
  repo: GitRepoInfo | null;
  status: GitStatusSnapshot | null;
};

export type GitBranch = {
  name: string;
  fullName: string;
  remote: boolean;
  current: boolean;
  upstream: string | null;
  lastCommit: string | null;
};

export type GitDeleteMergedBranchesResult = {
  deleted: string[];
  skipped: string[];
};

export type GitLogEntry = {
  sha: string;
  shortSha: string;
  author: string;
  authorEmail: string;
  timestampSecs: number;
  parents: string[];
  subject: string;
  filesChanged: number;
  insertions: number;
  deletions: number;
};

export type GitCommitFileChange = {
  path: string;
  originalPath: string | null;
  status: string;
  statusLabel: string;
  added: number;
  removed: number;
  isBinary: boolean;
};

export type GitDiffResult = {
  diffText: string;
  truncated: boolean;
};

export type GitDiffContentResult = {
  originalContent: string;
  modifiedContent: string;
  isBinary: boolean;
  fallbackPatch: string;
  truncated: boolean;
};

export type GitCommitResult = {
  commitSha: string;
  summary: string;
};

export type GitPushResult = {
  remote: string | null;
  branch: string | null;
  pushed: boolean;
};

export type PullStrategy = "ffOnly" | "rebase" | "merge";

export type GitPullResult = {
  remote: string | null;
  branch: string | null;
  pulled: boolean;
  strategy: PullStrategy;
  conflicts: string[];
  error: string | null;
};

export async function gitStatus(
  repoRoot: string,
  workspace?: WorkspaceEnv,
): Promise<GitStatusSnapshot> {
  return invoke("git_status", { repoRoot, workspace: workspace ?? null });
}

export async function gitBranches(
  repoRoot: string,
  workspace?: WorkspaceEnv,
): Promise<GitBranch[]> {
  return invoke("git_branches", { repoRoot, workspace: workspace ?? null });
}

export async function gitCheckoutBranch(
  repoRoot: string,
  name: string,
  remote: boolean,
  workspace?: WorkspaceEnv,
): Promise<void> {
  await invoke("git_checkout_branch", {
    repoRoot,
    name,
    remote,
    workspace: workspace ?? null,
  });
}

export async function gitCreateBranch(
  repoRoot: string,
  name: string,
  checkout: boolean,
  workspace?: WorkspaceEnv,
): Promise<void> {
  await invoke("git_create_branch", {
    repoRoot,
    name,
    checkout,
    workspace: workspace ?? null,
  });
}

export async function gitDeleteMergedBranches(
  repoRoot: string,
  workspace?: WorkspaceEnv,
): Promise<GitDeleteMergedBranchesResult> {
  return invoke("git_delete_merged_branches", {
    repoRoot,
    workspace: workspace ?? null,
  });
}

export async function gitPanelSnapshot(
  cwd: string,
  workspace?: WorkspaceEnv,
): Promise<GitPanelSnapshot> {
  return invoke("git_panel_snapshot", { cwd, workspace: workspace ?? null });
}

export async function gitResolveRepo(
  cwd: string,
  workspace?: WorkspaceEnv,
): Promise<GitRepoInfo | null> {
  return invoke("git_resolve_repo", { cwd, workspace: workspace ?? null });
}

export async function gitLog(
  repoRoot: string,
  opts?: { limit?: number; beforeSha?: string },
  workspace?: WorkspaceEnv,
): Promise<GitLogEntry[]> {
  return invoke("git_log", {
    repoRoot,
    limit: opts?.limit ?? null,
    beforeSha: opts?.beforeSha ?? null,
    workspace: workspace ?? null,
  });
}

export async function gitCommitFiles(
  repoRoot: string,
  sha: string,
  workspace?: WorkspaceEnv,
): Promise<GitCommitFileChange[]> {
  return invoke("git_commit_files", {
    repoRoot,
    sha,
    workspace: workspace ?? null,
  });
}

export async function gitCommit(
  repoRoot: string,
  message: string,
  workspace?: WorkspaceEnv,
): Promise<GitCommitResult> {
  return invoke("git_commit", {
    repoRoot,
    message,
    workspace: workspace ?? null,
  });
}

export async function gitStage(
  repoRoot: string,
  paths: string[],
  workspace?: WorkspaceEnv,
): Promise<void> {
  await invoke("git_stage", { repoRoot, paths, workspace: workspace ?? null });
}

export async function gitUnstage(
  repoRoot: string,
  paths: string[],
  workspace?: WorkspaceEnv,
): Promise<void> {
  await invoke("git_unstage", {
    repoRoot,
    paths,
    workspace: workspace ?? null,
  });
}

export async function gitDiscard(
  repoRoot: string,
  entries: GitDiscardEntry[],
  workspace?: WorkspaceEnv,
): Promise<void> {
  await invoke("git_discard", {
    repoRoot,
    entries,
    workspace: workspace ?? null,
  });
}

export async function gitFetch(
  repoRoot: string,
  workspace?: WorkspaceEnv,
): Promise<void> {
  await invoke("git_fetch", { repoRoot, workspace: workspace ?? null });
}

export async function gitPull(
  repoRoot: string,
  strategy: PullStrategy = "ffOnly",
  workspace?: WorkspaceEnv,
): Promise<GitPullResult> {
  return invoke("git_pull", {
    repoRoot,
    strategy,
    workspace: workspace ?? null,
  });
}

export async function gitPush(
  repoRoot: string,
  workspace?: WorkspaceEnv,
): Promise<GitPushResult> {
  return invoke("git_push", { repoRoot, workspace: workspace ?? null });
}

export async function gitRemoteUrl(
  repoRoot: string,
  name?: string,
  workspace?: WorkspaceEnv,
): Promise<string | null> {
  return invoke("git_remote_url", {
    repoRoot,
    name: name ?? null,
    workspace: workspace ?? null,
  });
}

export type WorktreeCreateResult = { path: string; branch: string };

export type WorktreeStatus = {
  path: string;
  branch: string | null;
  exists: boolean;
  dirty: boolean;
  dirtyCount: number;
  ahead: number;
  behind: number;
  merged: boolean;
};

export async function worktreeCreate(
  repoRoot: string,
  branch: string,
  base?: string | null,
  workspace?: WorkspaceEnv,
  attach = false,
): Promise<WorktreeCreateResult> {
  return invoke("worktree_create", {
    repoRoot,
    branch,
    base: base ?? null,
    workspace: workspace ?? null,
    attach,
  });
}

export async function worktreeStatus(
  repoRoot: string,
  path: string,
  workspace?: WorkspaceEnv,
): Promise<WorktreeStatus> {
  return invoke("worktree_status", {
    repoRoot,
    path,
    workspace: workspace ?? null,
  });
}

export async function worktreeRemove(
  repoRoot: string,
  path: string,
  deleteBranch: boolean,
  workspace?: WorkspaceEnv,
): Promise<void> {
  await invoke("worktree_remove", {
    repoRoot,
    path,
    deleteBranch,
    workspace: workspace ?? null,
  });
}

export async function worktreePrune(
  repoRoot: string,
  workspace?: WorkspaceEnv,
): Promise<void> {
  await invoke("worktree_prune", { repoRoot, workspace: workspace ?? null });
}

export async function gitDiffContent(
  repoRoot: string,
  path: string,
  staged: boolean,
  originalPath: string | null,
  workspace?: WorkspaceEnv,
): Promise<GitDiffContentResult> {
  return invoke("git_diff_content", {
    repoRoot,
    path,
    staged,
    originalPath,
    workspace: workspace ?? null,
  });
}

export async function gitCommitFileDiff(
  repoRoot: string,
  sha: string,
  path: string,
  originalPath: string | null,
  workspace?: WorkspaceEnv,
): Promise<GitDiffContentResult> {
  return invoke("git_commit_file_diff", {
    repoRoot,
    sha,
    path,
    originalPath,
    workspace: workspace ?? null,
  });
}

export async function gitShowCommit(
  repoRoot: string,
  sha: string,
  workspace?: WorkspaceEnv,
): Promise<GitDiffResult> {
  return invoke("git_show_commit", {
    repoRoot,
    sha,
    workspace: workspace ?? null,
  });
}

export async function gitDiff(
  repoRoot: string,
  path: string | null,
  staged: boolean,
  workspace?: WorkspaceEnv,
): Promise<GitDiffResult> {
  return invoke("git_diff", {
    repoRoot,
    path,
    staged,
    workspace: workspace ?? null,
  });
}

export type GithubAvailability = {
  installed: boolean;
  authenticated: boolean;
  account: string | null;
};

export type GithubChecks = { passed: number; failed: number; pending: number };

export type GithubPullRequest = {
  number: number;
  title: string;
  url: string;
  state: string;
  isDraft: boolean;
  reviewDecision: string | null;
  headRef: string | null;
  baseRef: string | null;
  checks: GithubChecks;
};

export async function githubAvailable(): Promise<GithubAvailability> {
  return invoke("github_available");
}

export async function githubPrStatus(
  repoRoot: string,
  branch: string | null,
  workspace?: WorkspaceEnv,
): Promise<GithubPullRequest | null> {
  return invoke("github_pr_status", {
    repoRoot,
    branch,
    workspace: workspace ?? null,
  });
}

export async function githubPrCreate(
  input: {
    repoRoot: string;
    title: string;
    body?: string;
    base?: string | null;
    draft?: boolean;
  },
  workspace?: WorkspaceEnv,
): Promise<GithubPullRequest> {
  return invoke("github_pr_create", {
    repoRoot: input.repoRoot,
    title: input.title,
    body: input.body ?? null,
    base: input.base ?? null,
    draft: input.draft ?? false,
    workspace: workspace ?? null,
  });
}

export type AgentBridgeInfo = { url: string; token: string };

export type AgentToolReply = {
  requestId: string;
  ok: boolean;
  result?: unknown;
  error?: string;
};

export async function agentBridgeStart(): Promise<AgentBridgeInfo> {
  return invoke("bridge_start");
}

export async function agentBridgeStop(): Promise<void> {
  return invoke("bridge_stop");
}

/** Mint a per-session bridge token bound to a root and a permission mode. */
export async function agentBridgeGrantSession(
  cwd: string,
  mode: string,
  depth = 0,
  sessionKey = "",
): Promise<string> {
  return invoke("bridge_grant_session", { cwd, mode, depth, sessionKey });
}

export async function agentBridgeReleaseSession(token: string): Promise<void> {
  return invoke("bridge_release_session", { token });
}

export async function agentBridgeSetMode(
  token: string,
  mode: string,
): Promise<void> {
  return invoke("bridge_set_mode", { token, mode });
}

export async function agentToolReply(reply: AgentToolReply): Promise<void> {
  return invoke("agni_tool_reply", { reply });
}

export type HarnessSession = {
  id: string;
  harness: string;
  title: string;
  cwd: string | null;
  updatedAt: number;
  messageCount: number;
  sizeBytes: number;
};

export type HarnessTool = {
  id: string | null;
  name: string;
  input: string | null;
  output: string | null;
};

export type HarnessMessage = {
  role: string;
  text: string;
  reasoning: string | null;
  tools: HarnessTool[];
  at: number;
};

export type HarnessTranscript = {
  id: string;
  harness: string;
  title: string;
  cwd: string | null;
  messages: HarnessMessage[];
  truncated: boolean;
};

/** Every past session the installed harnesses recorded. Read-only. */
export async function harnessSessions(): Promise<HarnessSession[]> {
  return invoke("harness_sessions");
}

/** Open one recorded session from where its harness stored it. */
export async function harnessTranscript(
  id: string,
): Promise<HarnessTranscript> {
  return invoke("harness_transcript", { id });
}

export type MemoryFile = {
  path: string;
  bytes: number;
  truncated: boolean;
  content: string;
};

/** The workspace's agent memory files (AGNI.md, AGENTS.md, CLAUDE.md, …). */
export async function workspaceMemory(root: string): Promise<MemoryFile[]> {
  return invoke("workspace_memory", { root });
}

export type AcpSkillInventory = { agent: string; names: string[] };

/** Skill directory names only; the native side returns no paths. */
export async function acpSkillInventory(
  projectRoot?: string | null,
): Promise<AcpSkillInventory[]> {
  return invoke("acp_skill_inventory", { projectRoot: projectRoot ?? null });
}

/** OMP's MCP files merged for display; the section keeps only server names. */
export async function acpOmpMcpConfig(
  cwd: string,
  workspace: WorkspaceEnv = { kind: "local" },
): Promise<unknown> {
  return invoke("acp_omp_mcp_config", {
    cwd,
    workspace,
    profileEnv: null,
    profileArgs: null,
  });
}

export const native = {
  pickFolder,
  fsFolderContext,
  fsReadFile,
  fsWriteFile,
  fsReadDir,
  fsCreateDir,
  fsDelete,
  acpSkillInventory,
  acpOmpMcpConfig,
  harnessSessions,
  harnessTranscript,
  agentBridgeStart,
  agentBridgeStop,
  agentBridgeGrantSession,
  agentBridgeReleaseSession,
  agentBridgeSetMode,
  agentToolReply,
  workspaceAuthorize,
  workspaceAuthorizeRoot,
  workspaceForget,
  workspaceCurrentDir,
  previewProbe,
  gitStatus,
  gitBranches,
  gitCheckoutBranch,
  gitCreateBranch,
  gitDeleteMergedBranches,
  gitPanelSnapshot,
  gitResolveRepo,
  gitLog,
  gitCommitFiles,
  gitCommit,
  gitStage,
  gitUnstage,
  gitDiscard,
  gitFetch,
  gitPull,
  gitPush,
  gitRemoteUrl,
  worktreeCreate,
  worktreeStatus,
  worktreeRemove,
  worktreePrune,
  githubAvailable,
  githubPrStatus,
  githubPrCreate,
  gitDiffContent,
  gitCommitFileDiff,
  gitShowCommit,
  gitDiff,
};
