import { describe, expect, it } from "vitest";
import {
  orderKnownAgents,
  PANEL_AGENTS,
} from "@/modules/agent-panel/lib/installedAgents";
import { usePreferencesStore } from "@/modules/settings/preferences";

describe("orderKnownAgents", () => {
  it("keeps only installed agents", () => {
    expect(orderKnownAgents(["kilo"])).toEqual(["kilo"]);
  });

  it("restores panel order regardless of probe order", () => {
    expect(orderKnownAgents(["pi", "opencode", "kilo"])).toEqual([
      "pi",
      "opencode",
      "kilo",
    ]);
    expect(orderKnownAgents(["kilo", "pi"])).toEqual(["pi", "kilo"]);
  });

  it("drops ids Agni no longer ships", () => {
    expect(orderKnownAgents(["kilo", "retired-agent"])).toEqual(["kilo"]);
    expect(orderKnownAgents([])).toEqual([]);
  });

  it("does not repeat an agent present in both the panel and the registry", () => {
    const before = usePreferencesStore.getState().installedAcpAgents;
    usePreferencesStore.setState({
      installedAcpAgents: [
        {
          id: "cline",
          label: "Cline",
          version: "1.0.0",
          program: "cline",
          args: ["--acp"],
          env: [],
          managed: true,
        },
      ],
    });
    try {
      expect(orderKnownAgents(["cline"])).toEqual(["cline"]);
    } finally {
      usePreferencesStore.setState({ installedAcpAgents: before });
    }
  });

  it("offers every agent when nothing is detected", () => {
    expect(orderKnownAgents(PANEL_AGENTS.map((agent) => agent.id))).toEqual([
      "pi",
      "opencode",
      "kilo",
      "commandcode",
      "claude",
      "hermes",
      "omp",
      "cline",
      "cursor",
      "devin",
      "github-copilot",
      "deepseek",
      "grok",
    ]);
  });
});
