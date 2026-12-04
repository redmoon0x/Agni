import { usePreferencesStore } from "@/modules/settings/preferences";
import type { ProfileEnvWire } from "./profile";

/**
 * The environment variable each harness reads for an API key, when it has one.
 * Harnesses that sign in through their own CLI (OpenCode, Kilo, Hermes, OMP)
 * have no entry: their credentials live in the harness's own store.
 */
export type ProviderCredential = {
  env: string;
  label: string;
  hint: string;
  docs: string;
};

export const PROVIDER_CREDENTIALS: Record<string, ProviderCredential> = {
  claude: {
    env: "ANTHROPIC_API_KEY",
    label: "Anthropic API key",
    hint: "Used by Claude Code in place of a Claude login.",
    docs: "https://console.anthropic.com/settings/keys",
  },
  commandcode: {
    env: "COMMAND_CODE_API_KEY",
    label: "Command Code API key",
    hint: "Command Code reads this key when it starts.",
    docs: "https://commandcode.ai",
  },
  codex: {
    env: "OPENAI_API_KEY",
    label: "OpenAI API key",
    hint: "Used by the Codex CLI in place of a ChatGPT login.",
    docs: "https://platform.openai.com/api-keys",
  },
  gemini: {
    env: "GEMINI_API_KEY",
    label: "Google AI API key",
    hint: "Used by the Gemini CLI for API-key access.",
    docs: "https://aistudio.google.com/apikey",
  },
  cline: {
    env: "CLINE_API_KEY",
    label: "Cline API key",
    hint: "Cline reads this key instead of its saved login.",
    docs: "https://docs.cline.bot/usage/cli-overview",
  },
  cursor: {
    env: "CURSOR_API_KEY",
    label: "Cursor API key",
    hint: "Used by the Cursor CLI instead of `agent login`.",
    docs: "https://cursor.com/docs/cli/overview",
  },
  deepseek: {
    env: "DEEPSEEK_API_KEY",
    label: "DeepSeek API key",
    hint: "Used by the DeepSeek CLI for API access.",
    docs: "https://platform.deepseek.com/api_keys",
  },
};

export function providerCredential(agent: string): ProviderCredential | null {
  return PROVIDER_CREDENTIALS[agent] ?? null;
}

/** Stable keychain account for one provider key. The value never reaches settings. */
export function providerKeyAccount(agent: string, env: string): string {
  return `provider:${agent}:${env}`;
}

/** Stable keychain account for one provider environment variable. */
export function providerEnvAccount(agent: string, name: string): string {
  return `provider-env:${agent}:${name}`;
}

/** Stable keychain account for one global environment variable. */
export function globalEnvAccount(name: string): string {
  return `global-env:${name}`;
}

/**
 * Provider environment, the provider key, then the profile's own environment.
 * The later entry wins, so an account can still override a provider-wide value.
 */
export function providerLaunchEnv(
  agent: string,
  profileEnv: readonly ProfileEnvWire[],
): ProfileEnvWire[] | undefined {
  const state = usePreferencesStore.getState();
  const vars = new Map<string, ProfileEnvWire>();
  for (const entry of state.globalEnv) {
    vars.set(entry.name, { name: entry.name, secret: entry.account });
  }
  for (const entry of state.providerEnv[agent] ?? []) {
    vars.set(entry.name, { name: entry.name, secret: entry.account });
  }
  const key = state.providerKeys[agent];
  if (key) vars.set(key.env, { name: key.env, secret: key.account });
  for (const entry of profileEnv) vars.set(entry.name, entry);
  return vars.size > 0 ? [...vars.values()] : undefined;
}
