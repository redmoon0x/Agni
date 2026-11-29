import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { native } from "@/lib/native";
import { useWorkspaceEnvStore } from "@/modules/workspace";
import {
  artboardPath,
  artboardTitle,
  designDir,
  starterArtboard,
} from "./lib/artboards";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Project root whose `.agni/design` folder is listed. */
  root: string | null;
  /** Open an artboard in the HTML preview tab, where element comments work. */
  onOpenArtboard: (path: string) => void;
};

/**
 * Artboards are ordinary HTML files under `.agni/design`, so review, diffs and
 * worktrees already cover them. This only lists and creates them.
 */
export function DesignDialog({
  open,
  onOpenChange,
  root,
  onOpenArtboard,
}: Props) {
  const workspace = useWorkspaceEnvStore((state) => state.env);
  const [names, setNames] = useState<string[] | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !root) return;
    let cancelled = false;
    setError(null);
    native
      .fsReadDir(designDir(root), false, workspace)
      .then((entries) => {
        if (cancelled) return;
        setNames(
          entries
            .filter(
              (entry) => entry.kind === "file" && entry.name.endsWith(".html"),
            )
            .map((entry) => entry.name)
            .sort((a, b) => a.localeCompare(b)),
        );
      })
      .catch(() => {
        if (!cancelled) setNames([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, root, workspace]);

  const create = async () => {
    if (!root) return;
    const target = artboardPath(root, draft);
    if (!target) {
      setError("Use a plain name: letters, digits, spaces, '-' or '_'.");
      return;
    }
    setError(null);
    try {
      await native.fsCreateDir(designDir(root), workspace).catch(() => {});
      await native.fsWriteFile(
        target,
        starterArtboard(artboardTitle(target)),
        workspace,
        "design",
      );
      setNames((current) => [
        ...(current ?? []),
        `${artboardTitle(target)}.html`,
      ]);
      setDraft("");
      onOpenArtboard(target);
      onOpenChange(false);
    } catch (failure) {
      setError(String(failure));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Design artboards</DialogTitle>
          <DialogDescription>
            Self-contained HTML in {root ? designDir(root) : ".agni/design"}.
            Open one, annotate an element, and your note goes to the composer.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <div className="max-h-64 space-y-0.5 overflow-y-auto">
            {names === null ? (
              <p className="px-1 py-2 text-[11px] text-muted-foreground">
                Loading...
              </p>
            ) : names.length === 0 ? (
              <p className="px-1 py-2 text-[11px] text-muted-foreground">
                No artboards yet. Ask the agent to write one, or create a
                starter.
              </p>
            ) : (
              names.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    if (!root) return;
                    onOpenArtboard(`${designDir(root)}/${name}`);
                    onOpenChange(false);
                  }}
                  className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-[12px] transition-colors hover:bg-foreground/[0.05]"
                >
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px]">
                    {name}
                  </span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    Open
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="flex items-center gap-2 border-t border-border/60 pt-2">
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void create();
              }}
              placeholder="new-artboard"
              spellCheck={false}
              className="min-w-0 flex-1 rounded-md border border-border/60 bg-background/70 px-2 py-1 font-mono text-[11px] outline-none focus:border-ring/60"
            />
            <Button
              size="sm"
              disabled={!root || draft.trim().length === 0}
              onClick={() => void create()}
            >
              Create
            </Button>
          </div>
          {error ? (
            <p className="text-[11px] text-destructive">{error}</p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
