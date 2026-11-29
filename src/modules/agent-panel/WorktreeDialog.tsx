import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { native, type WorktreeStatus } from "@/lib/native";
import { baseName } from "@/modules/agent-ui/lib/path";
import {
  isWorktreeCwd,
  worktreeBranch,
  worktreeRepoRoot,
} from "@/modules/source-control/lib/worktree";
import type { AgentTab } from "@/modules/tabs/lib/useTabs";

type Props = {
  tab: AgentTab;
  /** Resolved thread title, used for the suggested branch slug. */
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Open a fresh thread in the new worktree. */
  onOpenThread: (path: string) => void;
};

/**
 * Local vs Worktree for one thread. Creating a worktree opens a sibling thread
 * rooted there; removing one is refused while it has uncommitted changes, and
 * the branch is deleted only when it is already merged.
 */
export function WorktreeDialog({
  tab,
  title,
  open,
  onOpenChange,
  onOpenThread,
}: Props) {
  const cwd = tab.cwd;
  const inWorktree = isWorktreeCwd(cwd);
  const [repoRoot, setRepoRoot] = useState<string | null>(null);
  const [baseBranch, setBaseBranch] = useState<string | null>(null);
  const [branch, setBranch] = useState("");
  const [dirtyCount, setDirtyCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<WorktreeStatus | null>(null);
  const [attach, setAttach] = useState(false);
  const [deleteBranch, setDeleteBranch] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const path = cwd;
    if (!open || !path) return;
    let cancelled = false;
    setError(null);
    setDirtyCount(null);
    setStatus(null);
    setAttach(false);
    setDeleteBranch(false);
    void (async () => {
      const repo = await native
        .gitResolveRepo(path, tab.workspace)
        .catch(() => null);
      if (cancelled) return;
      setRepoRoot(repo?.repoRoot ?? worktreeRepoRoot(path) ?? path);
      setBaseBranch(repo?.branch ?? null);
      const slug = (title || baseName(path))
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48);
      setBranch(worktreeBranch(path) ?? `agni/${slug || "worktree"}`);
      if (!inWorktree) return;
      const status = await native
        .worktreeStatus(repo?.repoRoot ?? path, path, tab.workspace)
        .catch(() => null);
      if (cancelled) return;
      setStatus(status);
      setDirtyCount(status?.dirtyCount ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, cwd, tab.workspace, inWorktree, title]);

  const create = async () => {
    if (!cwd || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await native.worktreeCreate(
        repoRoot ?? cwd,
        branch.trim(),
        baseBranch,
        tab.workspace,
        attach,
      );
      onOpenThread(result.path);
      onOpenChange(false);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!cwd || busy) return;
    setBusy(true);
    setError(null);
    try {
      await native.worktreeRemove(
        repoRoot ?? cwd,
        cwd,
        deleteBranch,
        tab.workspace,
      );
      onOpenChange(false);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  };

  const recreate = async () => {
    const stored = worktreeBranch(cwd);
    if (!cwd || !stored || busy) return;
    setBusy(true);
    setError(null);
    try {
      await native.worktreeCreate(
        repoRoot ?? worktreeRepoRoot(cwd) ?? cwd,
        stored,
        null,
        tab.workspace,
        true,
      );
      onOpenChange(false);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Thread checkout</DialogTitle>
          <DialogDescription>
            {inWorktree
              ? "This thread works in its own worktree."
              : "This thread works in the main checkout."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-[12px]">
          <div className="flex items-center gap-2">
            <span className="rounded border border-border/60 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
              {inWorktree ? "Worktree" : "Local"}
            </span>
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground">
              {cwd ?? "No folder"}
            </span>
          </div>

          {inWorktree && status ? (
            <p className="text-[11px] text-muted-foreground">
              {status.exists
                ? `${status.ahead} ahead · ${status.behind} behind · ${status.merged ? "merged" : "not merged"}`
                : "Worktree missing — recreate it from its branch."}
              {status.exists && status.dirtyCount > 0
                ? ` · ${status.dirtyCount} uncommitted change${status.dirtyCount === 1 ? "" : "s"}`
                : ""}
            </p>
          ) : null}

          {inWorktree && status?.exists && status.merged ? (
            <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={deleteBranch}
                onChange={(event) => setDeleteBranch(event.target.checked)}
              />
              Delete the merged branch
              {status.branch ? (
                <span className="font-mono text-[10px]">{status.branch}</span>
              ) : null}
            </label>
          ) : null}

          {!inWorktree ? (
            <>
              <label className="block space-y-1">
                <span className="text-[11px] text-muted-foreground">
                  Branch for the new worktree
                </span>
                <input
                  value={branch}
                  onChange={(event) => setBranch(event.target.value)}
                  spellCheck={false}
                  className="w-full rounded-md border border-border/60 bg-background/70 px-2 py-1 font-mono text-[11px] outline-none focus:border-ring/60"
                />
              </label>
              <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={attach}
                  onChange={(event) => setAttach(event.target.checked)}
                />
                Attach an existing branch instead of creating it
              </label>
            </>
          ) : null}

          {error ? (
            <p className="text-[11px] text-destructive">{error}</p>
          ) : null}

          <div className="flex justify-end gap-2">
            {inWorktree ? (
              status?.exists === false ? (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void recreate()}
                >
                  Recreate worktree
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || (dirtyCount ?? 0) > 0}
                  onClick={() => void remove()}
                >
                  Remove worktree
                </Button>
              )
            ) : (
              <Button
                size="sm"
                disabled={busy || !cwd || branch.trim().length === 0}
                onClick={() => void create()}
              >
                Create worktree and open thread
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
