import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentId } from "@/modules/settings/store";
import { type WorkspaceEnv, workspaceScopeKey } from "@/modules/workspace";

export function agentTabKey(
  agent: AgentId,
  cwd: string | null,
  workspace: WorkspaceEnv,
): string {
  const root = (cwd ?? "")
    .replace(/\\/g, "/")
    .replace(/\/+$/, "")
    .toLowerCase();
  return `${agent}:${root}:${workspaceScopeKey(workspace)}`;
}

export type EditorTab = {
  id: number;
  kind: "editor";
  title: string;
  path: string;
  dirty: boolean;
  /**
   * True while the tab is in the transient "preview" state — opened by a
   * single-click in the explorer and not yet pinned by the user. A preview tab
   * is replaced by the next single-click rather than accumulating.
   */
  preview: boolean;
};

export type PreviewTab = {
  id: number;
  kind: "preview";
  title: string;
  url: string;
};

export type HttpClientTab = {
  id: number;
  kind: "http-client";
  title: string;
  url: string;
};

export type MarkdownTab = {
  id: number;
  kind: "markdown";
  title: string;
  path: string;
};

export type HtmlPreviewTab = {
  id: number;
  kind: "html";
  title: string;
  path: string;
};

export type ImageTab = {
  id: number;
  kind: "image";
  title: string;
  path: string;
};

export type PdfTab = {
  id: number;
  kind: "pdf";
  title: string;
  path: string;
};

export type GitDiffTab = {
  id: number;
  kind: "git-diff";
  title: string;
  path: string;
  repoRoot: string;
  mode: "-" | "+";
  originalPath: string | null;
};

export type GitHistoryTab = {
  id: number;
  kind: "git-history";
  title: string;
  repoRoot: string;
};

export type GitCommitFileDiffTab = {
  id: number;
  kind: "git-commit-file";
  title: string;
  repoRoot: string;
  sha: string;
  shortSha: string;
  subject: string;
  path: string;
  originalPath: string | null;
};

export type AgentTab = {
  id: number;
  kind: "agent";
  title: string;
  /** Stable identity: one tab per agent + cwd + workspace. */
  key: string;
  agent: AgentId;
  cwd: string | null;
  workspace: WorkspaceEnv;
  /** Preselected model for fanout tabs. */
  initialModel?: string | null;
  /** Prompt prefilled into the composer for fanout tabs. */
  initialPrompt?: string | null;
  /** Harness instance (account) this tab runs. */
  profileId?: string | null;
  /**
   * Sibling-thread discriminator: `btw` for a side question, `spawn:<n>` for a
   * thread an agent opened. Empty or absent for the main thread.
   */
  variant?: string | null;
  /** How many agent-requested spawns deep this thread is (main thread is 0). */
  spawnDepth?: number;
};

export type Tab =
  | EditorTab
  | PreviewTab
  | MarkdownTab
  | HtmlPreviewTab
  | ImageTab
  | PdfTab
  | GitDiffTab
  | GitHistoryTab
  | GitCommitFileDiffTab
  | HttpClientTab
  | AgentTab;

export type TabPatch = Partial<{
  title: string;
  path: string;
  dirty: boolean;
  url: string;
}>;

function basename(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : path;
}

function titleFromUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.host || url;
  } catch {
    return url || "preview";
  }
}

export function useTabs() {
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeId, setActiveId] = useState(0);
  // Second editor pane. When non-null the editor area shows `activeId` and
  // `secondaryId` side by side; null keeps the original single-pane layout.
  const [secondaryId, setSecondaryId] = useState<number | null>(null);
  const nextIdRef = useRef(1);
  const tabsRef = useRef(tabs);
  const activeIdRef = useRef(activeId);
  const secondaryIdRef = useRef<number | null>(secondaryId);

  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    secondaryIdRef.current = secondaryId;
  }, [secondaryId]);

  // Drop the split when its tab closes/changes kind, when it collides with the
  // primary slot, or when fewer than two editors remain.
  useEffect(() => {
    if (secondaryId === null) return;
    const sec = tabs.find((t) => t.id === secondaryId);
    const editorCount = tabs.filter((t) => t.kind === "editor").length;
    if (
      !sec ||
      sec.kind !== "editor" ||
      sec.id === activeId ||
      editorCount < 2
    ) {
      setSecondaryId(null);
    }
  }, [tabs, secondaryId, activeId]);

  /**
   * Opens a file in an editor tab.
   *
   * - `pin = true` (default) — opens or activates a **persistent** tab.
   *   If the path is currently in the preview slot it is promoted in-place.
   *   Use this for programmatic opens (AI diff, New File dialog, etc.).
   * - `pin = false` — VSCode-style **preview** tab. A single shared slot is
   *   reused: if a persistent tab for the path already exists it is activated;
   *   otherwise the current preview slot is replaced with the new path.
   */
  const openFileTab = useCallback((path: string, pin = true) => {
    let targetId: number | null = null;
    setTabs((curr) => {
      if (pin) {
        // Persistent open: find any existing editor tab, pin it if needed.
        const existing = curr.find(
          (t) => t.kind === "editor" && t.path === path,
        );
        if (existing) {
          targetId = existing.id;
          if ((existing as EditorTab).preview) {
            return curr.map((t) =>
              t.id === existing.id ? { ...t, preview: false } : t,
            );
          }
          return curr;
        }
        const id = nextIdRef.current++;
        targetId = id;
        return [
          ...curr,
          {
            id,
            kind: "editor",
            title: basename(path),
            path,
            dirty: false,
            preview: false,
          } satisfies EditorTab,
        ];
      } else {
        // Preview open: persistent tab for this path takes priority.
        const persistent = curr.find(
          (t) =>
            t.kind === "editor" && t.path === path && !(t as EditorTab).preview,
        );
        if (persistent) {
          targetId = persistent.id;
          return curr;
        }
        // Reuse the slot if it already shows the same path.
        const existingPreview = curr.find(
          (t) =>
            t.kind === "editor" && t.path === path && (t as EditorTab).preview,
        );
        if (existingPreview) {
          targetId = existingPreview.id;
          return curr;
        }
        // Replace the current preview slot, or append a new one.
        const previewIdx = curr.findIndex(
          (t) => t.kind === "editor" && (t as EditorTab).preview,
        );
        const id = nextIdRef.current++;
        targetId = id;
        const tab: EditorTab = {
          id,
          kind: "editor",
          title: basename(path),
          path,
          dirty: false,
          preview: true,
        };
        if (previewIdx === -1) return [...curr, tab];
        const next = [...curr];
        next[previewIdx] = tab;
        return next;
      }
    });
    if (targetId !== null) setActiveId(targetId);
    return targetId as number | null;
  }, []);

  /**
   * Promotes a preview tab to a persistent one. Called on double-click of the
   * tab title in the tab bar. Dirty edits also auto-promote (see `updateTab`).
   */
  const pinTab = useCallback((id: number) => {
    setTabs((curr) =>
      curr.map((t) =>
        t.id === id && t.kind === "editor" ? { ...t, preview: false } : t,
      ),
    );
  }, []);

  const newPreviewTab = useCallback((url: string) => {
    const id = nextIdRef.current++;
    setTabs((t) => [
      ...t,
      { id, kind: "preview", title: titleFromUrl(url), url },
    ]);
    setActiveId(id);
    return id;
  }, []);

  const newHttpClientTab = useCallback((url: string) => {
    const id = nextIdRef.current++;
    setTabs((t) => [
      ...t,
      {
        id,
        kind: "http-client",
        title: url ? titleFromUrl(url) : "HTTP",
        url,
      },
    ]);
    setActiveId(id);
    return id;
  }, []);

  const newMarkdownTab = useCallback((path: string) => {
    let targetId: number | null = null;
    setTabs((curr) => {
      const existing = curr.find(
        (t) => t.kind === "markdown" && t.path === path,
      );
      if (existing) {
        targetId = existing.id;
        return curr;
      }
      const id = nextIdRef.current++;
      targetId = id;
      return [...curr, { id, kind: "markdown", title: basename(path), path }];
    });
    if (targetId !== null) setActiveId(targetId);
    return targetId;
  }, []);

  const newHtmlPreviewTab = useCallback((path: string) => {
    let targetId: number | null = null;
    setTabs((curr) => {
      const existing = curr.find((t) => t.kind === "html" && t.path === path);
      if (existing) {
        targetId = existing.id;
        return curr;
      }
      const id = nextIdRef.current++;
      targetId = id;
      return [...curr, { id, kind: "html", title: basename(path), path }];
    });
    if (targetId !== null) setActiveId(targetId);
    return targetId;
  }, []);

  const newImageTab = useCallback((path: string) => {
    let targetId: number | null = null;
    setTabs((curr) => {
      const existing = curr.find((t) => t.kind === "image" && t.path === path);
      if (existing) {
        targetId = existing.id;
        return curr;
      }
      const id = nextIdRef.current++;
      targetId = id;
      return [...curr, { id, kind: "image", title: basename(path), path }];
    });
    if (targetId !== null) setActiveId(targetId);
    return targetId;
  }, []);

  const newPdfTab = useCallback((path: string) => {
    let targetId: number | null = null;
    setTabs((curr) => {
      const existing = curr.find((t) => t.kind === "pdf" && t.path === path);
      if (existing) {
        targetId = existing.id;
        return curr;
      }
      const id = nextIdRef.current++;
      targetId = id;
      return [...curr, { id, kind: "pdf", title: basename(path), path }];
    });
    if (targetId !== null) setActiveId(targetId);
    return targetId;
  }, []);

  const openGitDiffTab = useCallback(
    (input: {
      path: string;
      repoRoot: string;
      mode: "-" | "+";
      originalPath?: string | null;
      title?: string;
    }) => {
      const curr = tabsRef.current;
      const existing = curr.find(
        (t) =>
          t.kind === "git-diff" &&
          t.repoRoot === input.repoRoot &&
          t.path === input.path &&
          t.mode === input.mode,
      );
      const computedTitle =
        input.title ?? `${basename(input.path)} (${input.mode})`;
      const originalPath = input.originalPath ?? null;

      if (existing) {
        const nextTabs = curr.map((t) =>
          t.id === existing.id
            ? { ...t, title: computedTitle, originalPath }
            : t,
        );
        tabsRef.current = nextTabs;
        setTabs(nextTabs);
        setActiveId(existing.id);
        return existing.id;
      }

      const id = nextIdRef.current++;
      const nextTabs = [
        ...curr,
        {
          id,
          kind: "git-diff",
          title: computedTitle,
          path: input.path,
          repoRoot: input.repoRoot,
          mode: input.mode,
          originalPath,
        } satisfies GitDiffTab,
      ];
      tabsRef.current = nextTabs;
      setTabs(nextTabs);
      setActiveId(id);
      return id;
    },
    [],
  );

  const openCommitHistoryTab = useCallback(
    (input: { repoRoot: string; branch?: string | null }) => {
      const curr = tabsRef.current;
      const existing = curr.find(
        (t) => t.kind === "git-history" && t.repoRoot === input.repoRoot,
      );
      const title = input.branch ? `History · ${input.branch}` : "Git History";
      if (existing) {
        const nextTabs = curr.map((t) =>
          t.id === existing.id ? { ...t, title } : t,
        );
        tabsRef.current = nextTabs;
        setTabs(nextTabs);
        setActiveId(existing.id);
        return existing.id;
      }
      const id = nextIdRef.current++;
      const nextTabs = [
        ...curr,
        {
          id,
          kind: "git-history",
          title,
          repoRoot: input.repoRoot,
        } satisfies GitHistoryTab,
      ];
      tabsRef.current = nextTabs;
      setTabs(nextTabs);
      setActiveId(id);
      return id;
    },
    [],
  );

  const openCommitFileDiffTab = useCallback(
    (input: {
      repoRoot: string;
      sha: string;
      shortSha: string;
      subject: string;
      path: string;
      originalPath: string | null;
    }) => {
      const curr = tabsRef.current;
      const existing = curr.find(
        (t) =>
          t.kind === "git-commit-file" &&
          t.repoRoot === input.repoRoot &&
          t.sha === input.sha &&
          t.path === input.path,
      );
      const title = `${basename(input.path)} @ ${input.shortSha}`;
      if (existing) {
        const nextTabs = curr.map((t) =>
          t.id === existing.id
            ? {
                ...t,
                title,
                subject: input.subject,
                originalPath: input.originalPath,
              }
            : t,
        );
        tabsRef.current = nextTabs;
        setTabs(nextTabs);
        setActiveId(existing.id);
        return existing.id;
      }
      const id = nextIdRef.current++;
      const nextTabs = [
        ...curr,
        {
          id,
          kind: "git-commit-file",
          title,
          repoRoot: input.repoRoot,
          sha: input.sha,
          shortSha: input.shortSha,
          subject: input.subject,
          path: input.path,
          originalPath: input.originalPath,
        } satisfies GitCommitFileDiffTab,
      ];
      tabsRef.current = nextTabs;
      setTabs(nextTabs);
      setActiveId(id);
      return id;
    },
    [],
  );

  /** One tab per agent + cwd + workspace; re-opening an existing spec focuses it. */
  const newAgentTab = useCallback(
    (spec: {
      agent: AgentId;
      cwd: string | null;
      workspace: WorkspaceEnv;
      initialModel?: string | null;
      initialPrompt?: string | null;
      title?: string;
      profileId?: string | null;
      /** Sibling-thread discriminator (`btw`, `spawn:<n>`). */
      variant?: string | null;
      /** Spawn depth for agent-requested threads. */
      spawnDepth?: number;
      /** Agent tabs usually live in the right dock, not the workspace. */
      focus?: boolean;
    }) => {
      const focus = spec.focus !== false;
      const key = `${agentTabKey(spec.agent, spec.cwd, spec.workspace)}:${
        spec.profileId ?? ""
      }:${spec.initialModel ?? ""}:${spec.variant ?? ""}`;
      const curr = tabsRef.current;
      const existing = curr.find((t) => t.kind === "agent" && t.key === key);
      if (existing) {
        if (focus) setActiveId(existing.id);
        return existing.id;
      }
      const id = nextIdRef.current++;
      const nextTabs = [
        ...curr,
        {
          id,
          kind: "agent",
          title: spec.title ?? "Agent",
          key,
          agent: spec.agent,
          cwd: spec.cwd,
          workspace: spec.workspace,
          initialModel: spec.initialModel ?? null,
          initialPrompt: spec.initialPrompt ?? null,
          profileId: spec.profileId ?? null,
          variant: spec.variant ?? null,
          spawnDepth: spec.spawnDepth ?? 0,
        } satisfies AgentTab,
      ];
      tabsRef.current = nextTabs;
      setTabs(nextTabs);
      if (focus) setActiveId(id);
      return id;
    },
    [],
  );

  const closeTab = useCallback((id: number) => {
    setTabs((curr) => {
      const idx = curr.findIndex((t) => t.id === id);
      if (idx === -1) return curr;
      const next = curr.filter((t) => t.id !== id);
      setActiveId((active) => {
        if (id !== active) return active;
        return next[Math.max(0, idx - 1)]?.id ?? 0;
      });
      return next;
    });
  }, []);

  const updateTab = useCallback((id: number, patch: TabPatch) => {
    setTabs((t) =>
      t.map((x) => {
        if (x.id !== id) return x;
        if (x.kind === "preview") {
          return {
            ...x,
            ...(patch.title !== undefined && { title: patch.title }),
            ...(patch.url !== undefined && {
              url: patch.url,
              title: patch.title ?? titleFromUrl(patch.url),
            }),
          };
        }
        if (
          x.kind === "markdown" ||
          x.kind === "html" ||
          x.kind === "image" ||
          x.kind === "pdf"
        ) {
          return {
            ...x,
            ...(patch.title !== undefined && { title: patch.title }),
            ...(patch.path !== undefined && { path: patch.path }),
          };
        }
        // editor tab: auto-promote from preview the moment the file becomes dirty.
        const autoPin =
          patch.dirty === true && (x as EditorTab).preview
            ? { preview: false }
            : {};
        return {
          ...x,
          ...autoPin,
          ...(patch.title !== undefined && { title: patch.title }),
          ...(patch.dirty !== undefined && { dirty: patch.dirty }),
          ...(patch.path !== undefined && { path: patch.path }),
        };
      }),
    );
  }, []);

  /**
   * Opens a second editor pane. The primary pane keeps the current editor tab
   * and the split shows the next editor tab. Returns false when there aren't
   * two editor tabs to show.
   */
  const splitEditor = useCallback((): boolean => {
    const editors = tabsRef.current.filter(
      (t): t is EditorTab => t.kind === "editor",
    );
    if (editors.length < 2) return false;
    const active = activeIdRef.current;
    const primary = editors.find((t) => t.id === active) ?? editors[0];
    const other = editors.find((t) => t.id !== primary.id);
    if (!other) return false;
    if (primary.id !== active) setActiveId(primary.id);
    setSecondaryId(other.id);
    return true;
  }, []);

  const closeSplit = useCallback(() => setSecondaryId(null), []);

  const toggleSplitEditor = useCallback((): boolean => {
    if (secondaryIdRef.current !== null) {
      setSecondaryId(null);
      return true;
    }
    return splitEditor();
  }, [splitEditor]);

  const selectByIndex = useCallback(
    (idx: number) => {
      const t = tabs[idx];
      if (t) setActiveId(t.id);
    },
    [tabs],
  );

  const resetWorkspace = useCallback(() => {
    setTabs([]);
    setActiveId(0);
    setSecondaryId(null);
  }, []);

  return {
    tabs,
    activeId,
    setActiveId,
    secondaryId,
    setSecondaryId,
    openFileTab,
    pinTab,
    newPreviewTab,
    newHttpClientTab,
    newMarkdownTab,
    newHtmlPreviewTab,
    newImageTab,
    newPdfTab,
    openGitDiffTab,
    openCommitHistoryTab,
    openCommitFileDiffTab,
    newAgentTab,
    closeTab,
    updateTab,
    selectByIndex,
    splitEditor,
    closeSplit,
    toggleSplitEditor,
    resetWorkspace,
  };
}
