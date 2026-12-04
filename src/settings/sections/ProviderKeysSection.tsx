import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { AgentIcon } from "@/modules/agent-panel/AgentIcon";
import { PANEL_AGENTS } from "@/modules/agent-panel/lib/installedAgents";
import {
  globalEnvAccount,
  providerCredential,
  providerEnvAccount,
  providerKeyAccount,
} from "@/modules/agent-panel/lib/providerCredentials";
import { usePreferencesStore } from "@/modules/settings/preferences";
import {
  setGlobalEnv,
  setProviderEnv,
  setProviderKeys,
  type ProviderEnvRecord,
} from "@/modules/settings/store";

type KeyStatus = { saved: boolean; env: boolean };
type EnvDraft = { name: string; value: string };

const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

function statusText(status: KeyStatus | undefined, env: string): string {
  if (!status) return "Checking connection...";
  if (status.saved) {
    return status.env
      ? "Saved key; environment variable also set"
      : "Key saved in secure system storage";
  }
  if (status.env) return `Using ${env} from your environment`;
  return "No API key configured";
}

function GlobalEnvCard() {
  const globalEnv = usePreferencesStore((state) => state.globalEnv);
  const [draft, setDraft] = useState<EnvDraft>({ name: "", value: "" });
  const [busy, setBusy] = useState(false);

  const add = async () => {
    const name = draft.name.trim();
    if (!ENV_NAME.test(name)) {
      toast.error(
        "Variable names use letters, digits and underscores, and cannot start with a digit.",
      );
      return;
    }
    if (!draft.value) {
      toast.error("Enter a value for the variable.");
      return;
    }
    setBusy(true);
    try {
      const account = globalEnvAccount(name);
      await invoke("secret_set", { account, value: draft.value });
      const current = usePreferencesStore.getState().globalEnv;
      await setGlobalEnv([
        ...current.filter((entry) => entry.name !== name),
        { name, account },
      ]);
      setDraft({ name: "", value: "" });
      toast.success(`Global: ${name} saved in the OS keychain.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (record: ProviderEnvRecord) => {
    setBusy(true);
    try {
      await invoke("secret_delete", { account: record.account });
      const current = usePreferencesStore.getState().globalEnv;
      await setGlobalEnv(current.filter((entry) => entry.name !== record.name));
      toast.success(`Global: ${record.name} removed.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-border/60 bg-card/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12.5px] font-medium">
          Global environment variables
        </span>
        <span
          role="status"
          className="ml-auto text-[10px] font-medium text-muted-foreground"
        >
          {globalEnv.length} variable{globalEnv.length === 1 ? "" : "s"}
        </span>
      </div>
      <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
        Added to every ACP harness Agni starts. Provider variables and a profile
        environment override a name from here.
      </p>
      <details className="mt-2 rounded-md border border-border/50 bg-background/40">
        <summary className="cursor-pointer px-2 py-1.5 text-[10.5px] font-medium text-muted-foreground">
          Environment variables ({globalEnv.length})
        </summary>
        <div className="space-y-1 border-t border-border/50 px-2 py-2">
          {globalEnv.map((record) => (
            <div
              key={record.name}
              className="flex items-center gap-2 rounded px-1 py-0.5 hover:bg-foreground/[0.04]"
            >
              <code className="min-w-0 flex-1 truncate font-mono text-[10px]">
                {record.name}
              </code>
              <button
                type="button"
                onClick={() => void remove(record)}
                disabled={busy}
                className="rounded px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
              >
                Remove
              </button>
            </div>
          ))}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void add();
            }}
            className="flex flex-wrap items-center gap-1.5"
          >
            <Input
              value={draft.name}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  name: event.target.value,
                }))
              }
              placeholder="NAME"
              aria-label="Global variable name"
              autoComplete="off"
              spellCheck={false}
              maxLength={128}
              className="h-7 min-w-0 max-w-40 flex-1 font-mono text-[10px]"
            />
            <Input
              type="password"
              value={draft.value}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  value: event.target.value,
                }))
              }
              placeholder="value"
              aria-label="Global variable value"
              autoComplete="off"
              spellCheck={false}
              maxLength={4096}
              className="h-7 min-w-0 max-w-48 flex-1 text-[10px]"
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              className="h-7 text-[10px]"
              disabled={!draft.name.trim() || !draft.value || busy}
            >
              Add
            </Button>
          </form>
          <p className="text-[9.5px] leading-relaxed text-muted-foreground/80">
            Values are saved in the keychain and never shown again.
          </p>
        </div>
      </details>
    </div>
  );
}

export function ProviderKeysSection({
  canSignIn,
  onSignIn,
}: {
  canSignIn: (agent: string) => boolean;
  onSignIn: (agent: string) => void;
}) {
  const installed = usePreferencesStore((state) => state.installedAcpAgents);
  const providerKeys = usePreferencesStore((state) => state.providerKeys);
  const providerEnv = usePreferencesStore((state) => state.providerEnv);
  const [status, setStatus] = useState<Record<string, KeyStatus>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [envDrafts, setEnvDrafts] = useState<Record<string, EnvDraft>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const agents = useMemo(() => {
    const map = new Map<string, string>();
    for (const agent of PANEL_AGENTS) {
      if (agent.id !== "pi") map.set(agent.id, agent.label);
    }
    for (const agent of installed) {
      if (agent.id !== "dev-replay") map.set(agent.id, agent.label);
    }
    return [...map.entries()]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [installed]);

  useEffect(() => {
    let cancelled = false;
    const read = async () => {
      const next: Record<string, KeyStatus> = {};
      await Promise.all(
        agents.map(async ({ id }) => {
          const credential = providerCredential(id);
          if (!credential) return;
          const record = providerKeys[id];
          const account =
            record?.account ?? providerKeyAccount(id, credential.env);
          const [saved, env] = await Promise.all([
            invoke<boolean>("secret_has", { account }).catch(() => false),
            invoke<boolean>("env_var_present", {
              name: credential.env,
            }).catch(() => false),
          ]);
          next[id] = { saved: Boolean(record) && saved, env };
        }),
      );
      if (!cancelled) setStatus(next);
    };
    void read();
    return () => {
      cancelled = true;
    };
  }, [agents, providerKeys]);

  const saveKey = async (agent: string, label: string) => {
    const credential = providerCredential(agent);
    const value = (drafts[agent] ?? "").trim();
    if (!credential || !value || busy !== null) return;
    setBusy(`key:${agent}`);
    try {
      const account = providerKeyAccount(agent, credential.env);
      await invoke("secret_set", { account, value });
      await setProviderKeys({
        ...usePreferencesStore.getState().providerKeys,
        [agent]: { env: credential.env, account },
      });
      setDrafts((current) => ({ ...current, [agent]: "" }));
      setStatus((current) => ({
        ...current,
        [agent]: { saved: true, env: current[agent]?.env ?? false },
      }));
      toast.success(`${label}: ${credential.label} saved in the OS keychain.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const removeKey = async (agent: string, label: string) => {
    const credential = providerCredential(agent);
    if (!credential || busy !== null) return;
    setBusy(`key:${agent}`);
    try {
      const record = usePreferencesStore.getState().providerKeys[agent];
      const account =
        record?.account ?? providerKeyAccount(agent, credential.env);
      await invoke("secret_delete", { account });
      const next = { ...usePreferencesStore.getState().providerKeys };
      delete next[agent];
      await setProviderKeys(next);
      setStatus((current) => ({
        ...current,
        [agent]: { saved: false, env: current[agent]?.env ?? false },
      }));
      toast.success(`${label}: saved key removed.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const addEnv = async (agent: string, label: string) => {
    const draft = envDrafts[agent] ?? { name: "", value: "" };
    const name = draft.name.trim();
    const value = draft.value;
    if (!ENV_NAME.test(name)) {
      toast.error(
        "Variable names use letters, digits and underscores, and cannot start with a digit.",
      );
      return;
    }
    if (!value) {
      toast.error("Enter a value for the variable.");
      return;
    }
    if (busy !== null) return;
    setBusy(`env:${agent}`);
    try {
      const account = providerEnvAccount(agent, name);
      await invoke("secret_set", { account, value });
      const state = usePreferencesStore.getState();
      const current = state.providerEnv[agent] ?? [];
      await setProviderEnv({
        ...state.providerEnv,
        [agent]: [
          ...current.filter((entry) => entry.name !== name),
          { name, account },
        ],
      });
      setEnvDrafts((currentDrafts) => ({
        ...currentDrafts,
        [agent]: { name: "", value: "" },
      }));
      toast.success(`${label}: ${name} saved in the OS keychain.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const removeEnv = async (
    agent: string,
    label: string,
    record: ProviderEnvRecord,
  ) => {
    if (busy !== null) return;
    setBusy(`env:${agent}`);
    try {
      await invoke("secret_delete", { account: record.account });
      const state = usePreferencesStore.getState();
      await setProviderEnv({
        ...state.providerEnv,
        [agent]: (state.providerEnv[agent] ?? []).filter(
          (entry) => entry.name !== record.name,
        ),
      });
      toast.success(`${label}: ${record.name} removed.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div>
        <p className="text-[12px] font-medium">Sign-ins and keys</p>
        <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
          Keys and environment values are stored in the OS keychain, never in
          settings, and added to every process Agni starts for that harness. A
          profile environment value with the same name wins. Restart a running
          thread to pick up a changed key.
        </p>
      </div>
      <GlobalEnvCard />
      <div className="grid gap-2">
        {agents.map(({ id, label }) => {
          const credential = providerCredential(id);
          const current = status[id];
          const draft = drafts[id] ?? "";
          const envRecords = providerEnv[id] ?? [];
          const envDraft = envDrafts[id] ?? { name: "", value: "" };
          const tone = current?.saved
            ? "text-emerald-500"
            : current?.env
              ? "text-primary"
              : "text-muted-foreground";
          return (
            <div
              key={id}
              className="rounded-lg border border-border/60 bg-card/40 p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <AgentIcon agent={id} size={16} />
                <span className="text-[12.5px] font-medium">{label}</span>
                <span
                  role="status"
                  className={cn("ml-auto text-[10px] font-medium", tone)}
                >
                  {credential
                    ? statusText(current, credential.env)
                    : envRecords.length > 0
                      ? `${envRecords.length} environment variable${envRecords.length === 1 ? "" : "s"}`
                      : "CLI sign-in"}
                </span>
              </div>
              <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
                {credential ? (
                  <>
                    {credential.hint} Sent as{" "}
                    <code className="rounded bg-foreground/[0.05] px-1 py-px font-mono text-[9.5px]">
                      {credential.env}
                    </code>
                    .
                  </>
                ) : (
                  "Signs in through its own CLI. Add the provider variables it needs below."
                )}
              </p>

              {credential ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void saveKey(id, label);
                  }}
                  className="mt-2 flex flex-wrap items-center gap-1.5"
                >
                  <Input
                    type="password"
                    value={draft}
                    onChange={(event) =>
                      setDrafts((currentDrafts) => ({
                        ...currentDrafts,
                        [id]: event.target.value,
                      }))
                    }
                    placeholder={
                      current?.saved ? "Replace saved key" : "Enter API key"
                    }
                    aria-label={`${label} ${credential.label}`}
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={4096}
                    className="h-8 min-w-0 max-w-80 flex-1 text-[11px]"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    className="h-8 text-[11px]"
                    disabled={!draft.trim() || busy !== null}
                  >
                    {busy === `key:${id}` ? "Saving..." : "Save key"}
                  </Button>
                  {current?.saved ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 text-[11px]"
                      disabled={busy !== null}
                      onClick={() => void removeKey(id, label)}
                    >
                      Remove saved key
                    </Button>
                  ) : null}
                </form>
              ) : null}

              <details className="mt-2 rounded-md border border-border/50 bg-background/40">
                <summary className="cursor-pointer px-2 py-1.5 text-[10.5px] font-medium text-muted-foreground">
                  Environment variables ({envRecords.length})
                </summary>
                <div className="space-y-1 border-t border-border/50 px-2 py-2">
                  {envRecords.length > 0 ? (
                    <div className="space-y-1">
                      {envRecords.map((record) => (
                        <div
                          key={record.name}
                          className="flex items-center gap-2 rounded px-1 py-0.5 hover:bg-foreground/[0.04]"
                        >
                          <code className="min-w-0 flex-1 truncate font-mono text-[10px]">
                            {record.name}
                          </code>
                          <button
                            type="button"
                            onClick={() => void removeEnv(id, label, record)}
                            disabled={busy !== null}
                            className="rounded px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void addEnv(id, label);
                    }}
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    <Input
                      value={envDraft.name}
                      onChange={(event) =>
                        setEnvDrafts((currentDrafts) => ({
                          ...currentDrafts,
                          [id]: {
                            name: event.target.value,
                            value: currentDrafts[id]?.value ?? "",
                          },
                        }))
                      }
                      placeholder="NAME"
                      aria-label={`${label} variable name`}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={128}
                      className="h-7 min-w-0 max-w-40 flex-1 font-mono text-[10px]"
                    />
                    <Input
                      type="password"
                      value={envDraft.value}
                      onChange={(event) =>
                        setEnvDrafts((currentDrafts) => ({
                          ...currentDrafts,
                          [id]: {
                            name: currentDrafts[id]?.name ?? "",
                            value: event.target.value,
                          },
                        }))
                      }
                      placeholder="value"
                      aria-label={`${label} variable value`}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={4096}
                      className="h-7 min-w-0 max-w-48 flex-1 text-[10px]"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant="secondary"
                      className="h-7 text-[10px]"
                      disabled={
                        !envDraft.name.trim() ||
                        !envDraft.value ||
                        busy !== null
                      }
                    >
                      Add
                    </Button>
                  </form>
                  <p className="text-[9.5px] leading-relaxed text-muted-foreground/80">
                    Values are saved in the keychain and never shown again.
                  </p>
                </div>
              </details>

              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {credential ? (
                  <a
                    href={credential.docs}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[10px] text-primary hover:underline"
                  >
                    Get a key
                  </a>
                ) : null}
                {canSignIn(id) ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-[10.5px]"
                    onClick={() => onSignIn(id)}
                  >
                    Sign in
                  </Button>
                ) : (
                  <span className="text-[10px] text-muted-foreground">
                    Add a profile below to sign in.
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[10px] leading-relaxed text-muted-foreground">
        The environment editor is the escape hatch for harnesses whose key
        variable is provider-specific; use the named key field when the harness
        has one.
      </p>
    </div>
  );
}
