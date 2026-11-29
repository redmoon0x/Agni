import {
  ArrowDown01Icon,
  Cancel01Icon,
  Folder01Icon,
  FolderAddIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { native } from "@/lib/native";
import { usePreferencesStore } from "@/modules/settings/preferences";
import { useDockLocation } from "@/modules/terminal-dock/lib/dockLocation";
import { useWorkspaceEnvStore } from "@/modules/workspace";
import { closeProject, openProject } from "./actions";
import {
  findProjectForCwd,
  projectLabel,
  resolveActiveProject,
} from "./lib/registry";

/**
 * Project switcher for the threads rail. Lists every open project, marks the
 * active one, and lets the user add a folder or close a project. The active
 * project's root drives the explorer and every path-scoped surface.
 */
export function ProjectSwitcher({
  onSelectProject,
}: {
  onSelectProject: (id: string) => void;
}) {
  const projects = usePreferencesStore((state) => state.projects);
  const activeProjectId = usePreferencesStore((state) => state.activeProjectId);
  const workspaceEnv = useWorkspaceEnvStore((state) => state.env);
  const active = useMemo(
    () => resolveActiveProject(projects, activeProjectId),
    [projects, activeProjectId],
  );
  const dockCwd = useDockLocation((state) => state.cwd);
  // The dock's folder is a suggestion: outside every project it is offered as a
  // new one; inside another open project it offers a switch to that project.
  const dockProject = dockCwd ? findProjectForCwd(projects, dockCwd) : null;
  const outsideProject = dockCwd && !dockProject ? dockCwd : null;
  const dockSuggestion =
    dockProject && dockProject.id !== active?.id ? dockProject : null;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const addFolder = async () => {
    try {
      const picked = await native.pickFolder(
        "Add project folder",
        active?.root ?? undefined,
      );
      if (!picked) return;
      await openProject({ root: picked, workspace: workspaceEnv });
      setOpen(false);
    } catch {
      // Picker cancellation and authorization failures are both non-fatal.
    }
  };

  return (
    <div ref={rootRef} className="relative shrink-0 px-2 pt-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label="Switch project"
        className="flex w-full items-center gap-1.5 rounded-md border border-border/60 bg-background/60 px-2 py-1 text-left text-[11px] transition-colors hover:border-ring/40 hover:bg-foreground/[0.04]"
      >
        <HugeiconsIcon
          icon={Folder01Icon}
          size={12}
          strokeWidth={1.8}
          className="shrink-0 text-muted-foreground"
        />
        <span className="truncate font-medium text-foreground/90">
          {active?.label ?? "No project"}
        </span>
        <span className="flex-1" />
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          size={10}
          strokeWidth={2}
          className="shrink-0 text-muted-foreground"
        />
      </button>

      {open ? (
        <div className="absolute left-2 right-2 top-[calc(100%+4px)] z-30 overflow-hidden rounded-lg border border-border/70 bg-popover/95 shadow-lg backdrop-blur">
          <div className="max-h-64 overflow-y-auto p-1">
            {projects.length === 0 ? (
              <p className="px-2 py-3 text-center text-[11px] text-muted-foreground">
                No projects open
              </p>
            ) : (
              projects.map((project) => {
                const isActive = project.id === active?.id;
                return (
                  <div
                    key={project.id}
                    className="group flex items-center gap-1 rounded px-1.5 py-1 hover:bg-foreground/[0.06]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        void onSelectProject(project.id);
                        setOpen(false);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                      title={project.root}
                    >
                      <span className="grid size-4 shrink-0 place-items-center">
                        {isActive ? (
                          <HugeiconsIcon
                            icon={Tick02Icon}
                            size={11}
                            strokeWidth={2.2}
                            className="text-primary"
                          />
                        ) : null}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[11px] font-medium text-foreground/90">
                          {project.label}
                        </span>
                        <span className="block truncate text-[10px] text-muted-foreground/70">
                          {project.root}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Close ${project.label}`}
                      title="Close project"
                      onClick={() => void closeProject(project.id)}
                      className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground/50 opacity-0 transition-opacity hover:bg-foreground/[0.08] hover:text-foreground group-hover:opacity-100"
                    >
                      <HugeiconsIcon
                        icon={Cancel01Icon}
                        size={11}
                        strokeWidth={2}
                      />
                    </button>
                  </div>
                );
              })
            )}
          </div>
          <button
            type="button"
            onClick={() => void addFolder()}
            className="flex w-full items-center gap-1.5 border-t border-border/60 px-2.5 py-1.5 text-left text-[11px] text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
          >
            <HugeiconsIcon icon={FolderAddIcon} size={12} strokeWidth={1.8} />
            Add folder as project
          </button>
          {outsideProject ? (
            <button
              type="button"
              onClick={() => {
                void openProject({
                  root: outsideProject,
                  workspace: workspaceEnv,
                });
                setOpen(false);
              }}
              title={outsideProject}
              className="flex w-full items-center gap-1.5 border-t border-border/60 px-2.5 py-1.5 text-left text-[11px] text-primary/90 transition-colors hover:bg-foreground/[0.05]"
            >
              <HugeiconsIcon icon={FolderAddIcon} size={12} strokeWidth={1.8} />
              Add {projectLabel(outsideProject)} from the dock
            </button>
          ) : null}
          {dockSuggestion ? (
            <button
              type="button"
              onClick={() => {
                void onSelectProject(dockSuggestion.id);
                setOpen(false);
              }}
              title={dockSuggestion.root}
              className="flex w-full items-center gap-1.5 border-t border-border/60 px-2.5 py-1.5 text-left text-[11px] text-primary/90 transition-colors hover:bg-foreground/[0.05]"
            >
              <HugeiconsIcon icon={Folder01Icon} size={12} strokeWidth={1.8} />
              Switch to {dockSuggestion.label} from the dock
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
