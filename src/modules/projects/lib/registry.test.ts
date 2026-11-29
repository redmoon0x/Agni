import { describe, expect, it } from "vitest";
import {
  createProject,
  findProjectForCwd,
  migrateLegacyProject,
  nextActiveId,
  projectsForWorkspace,
  parseProjects,
  projectId,
  removeProject,
  resolveActiveProject,
  upsertProject,
} from "./registry";

const local = { kind: "local" as const };

describe("project registry", () => {
  it("derives the same id for root spelling variants", () => {
    expect(projectId("C:\\repo\\app\\", local)).toBe(projectId("c:/repo/app", local));
  });

  it("scopes ids by workspace", () => {
    const wsl = { kind: "wsl" as const, distro: "Ubuntu" };
    expect(projectId("/repo", local)).not.toBe(projectId("/repo", wsl));
  });

  it("labels from the trailing path segment", () => {
    expect(createProject({ root: "C:\\work\\agni\\", workspace: local }).label).toBe("agni");
  });

  it("upserts without duplicating", () => {
    const a = createProject({ root: "/a", workspace: local });
    const b = createProject({ root: "/b", workspace: local });
    const list = upsertProject([a], b);
    expect(list).toHaveLength(2);
    const renamed = { ...a, label: "renamed" };
    const again = upsertProject(list, renamed);
    expect(again).toHaveLength(2);
    expect(again[0].label).toBe("renamed");
  });

  it("removes by id", () => {
    const a = createProject({ root: "/a", workspace: local });
    const b = createProject({ root: "/b", workspace: local });
    expect(removeProject([a, b], a.id)).toEqual([b]);
  });

  it("finds the deepest matching project for a cwd", () => {
    const outer = createProject({ root: "/work", workspace: local });
    const inner = createProject({ root: "/work/app", workspace: local });
    expect(findProjectForCwd([outer, inner], "/work/app/src")?.id).toBe(inner.id);
    expect(findProjectForCwd([outer, inner], "/work/other")?.id).toBe(outer.id);
    expect(findProjectForCwd([outer], "/elsewhere")).toBeNull();
  });

  it("resolves active, falling back to the first project", () => {
    const a = createProject({ root: "/a", workspace: local });
    const b = createProject({ root: "/b", workspace: local });
    expect(resolveActiveProject([a, b], b.id)?.id).toBe(b.id);
    expect(resolveActiveProject([a, b], "missing")?.id).toBe(a.id);
    expect(resolveActiveProject([], a.id)).toBeNull();
  });

  it("picks a neighbour when the active one closes", () => {
    const a = createProject({ root: "/a", workspace: local });
    const b = createProject({ root: "/b", workspace: local });
    const c = createProject({ root: "/c", workspace: local });
    expect(nextActiveId([a, b, c], b.id)).toBe(c.id);
    expect(nextActiveId([a, b, c], c.id)).toBe(b.id);
    expect(nextActiveId([a], a.id)).toBeNull();
  });

  it("parses malformed persisted entries away", () => {
    const parsed = parseProjects([
      { root: "/ok", workspace: { kind: "local" } },
      { root: "", workspace: { kind: "local" } },
      { root: "/wsl", workspace: { kind: "wsl", distro: "Ubuntu" } },
      { root: "/bad", workspace: { kind: "wsl" } },
      "nope",
      null,
    ]);
    expect(parsed.map((p) => p.root)).toEqual(["/ok", "/wsl"]);
  });

  it("migrates the legacy single root once", () => {
    const migrated = migrateLegacyProject([], "C:\\repo");
    expect(migrated).toHaveLength(1);
    expect(migrateLegacyProject(migrated, "C:\\repo")).toHaveLength(1);
  });

  it("filters projects by workspace scope", () => {
    const localA = createProject({ root: "/a", workspace: local });
    const wsl = { kind: "wsl" as const, distro: "Ubuntu" };
    const remoteB = createProject({ root: "/b", workspace: wsl });
    expect(projectsForWorkspace([localA, remoteB], local)).toEqual([localA]);
    expect(projectsForWorkspace([localA, remoteB], wsl)).toEqual([remoteB]);
    expect(
      projectsForWorkspace([localA, remoteB], {
        kind: "wsl",
        distro: "Debian",
      }),
    ).toEqual([]);
  });
});
