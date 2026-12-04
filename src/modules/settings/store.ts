import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { LazyStore } from "@tauri-apps/plugin-store";
import { isAcpAgentId } from "@/modules/acp-agent/lib/agent";
import type { AccountHold } from "@/modules/agent-panel/lib/accountLimit";
import type { ModelHealthEntry } from "@/modules/agent-panel/lib/modelHealth";
import {
  type AgniRuntimeMode,
  parseAgniRuntimeMode,
} from "@/modules/acp-agent/lib/runtimeModes";
import { parseDirectoryList } from "@/modules/acp-agent/lifecycle";
import {
  type InstalledAcpAgent,
  parseInstalledAcpAgents,
} from "@/modules/acp-agent/registry";
import {
  type AgentSessionsPref,
  EMPTY_AGENT_SESSIONS,
  parseAgentSessions,
} from "@/modules/agent-panel/lib/agentSessions";
import {
  type CatalogModel,
  type ModelCatalogEntry,
  mergeModelCatalog,
  parseModelCatalog,
  parseModelPreferences,
} from "@/modules/agent-panel/lib/modelCatalog";
import {
  type AgentProfile,
  parseAgentProfiles,
} from "@/modules/agent-panel/lib/profile";
import {
  parseProjects,
  type ProjectEntry,
} from "@/modules/projects/lib/registry";
import type { KeyBinding, ShortcutId } from "@/modules/shortcuts/shortcuts";

export type ThemePref = "system" | "light" | "dark";

/** Agents either fill the workspace (T3-style) or dock to the right. */
export type AgentPanelMode = "focus" | "dock";

export const DEFAULT_THEME_ID = "agni-default";

export type BackgroundKind = "none" | "image";

export const EDITOR_THEMES = [
  "atomone",
  "aura",
  "copilot",
  "github-dark",
  "github-light",
  "gruvbox-dark",
  "nord",
  "tokyo-night",
  "xcode-dark",
  "xcode-light",
] as const;

export type EditorThemeId = (typeof EDITOR_THEMES)[number];

export const EDITOR_THEME_LABELS: Record<EditorThemeId, string> = {
  atomone: "Atom One",
  aura: "Aura",
  copilot: "Copilot",
  "github-dark": "GitHub Dark",
  "github-light": "GitHub Light",
  "gruvbox-dark": "Gruvbox Dark",
  nord: "Nord",
  "tokyo-night": "Tokyo Night",
  "xcode-dark": "Xcode Dark",
  "xcode-light": "Xcode Light",
};

export type AgentId = string;

const REGISTRY_AGENT_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

export type PromptSoundPref = "off" | "sound" | "both";

export function parsePromptSound(value: unknown): PromptSoundPref | null {
  return value === "off" || value === "sound" || value === "both"
    ? value
    : null;
}

function parseRuntimeModeMap(value: unknown): Record<string, AgniRuntimeMode> {
  if (typeof value !== "object" || value === null) return {};
  const out: Record<string, AgniRuntimeMode> = {};
  for (const [key, mode] of Object.entries(value)) {
    const parsed = parseAgniRuntimeMode(mode);
    if (parsed) out[key] = parsed;
  }
  return out;
}

export type AccountUsageSnapshot = {
  checkedAt: number;
  status: string;
  message: string | null;
  plan: string | null;
  windows: {
    label: string;
    usedPercent: number;
    resetsAt: string | null;
  }[];
};

export type ProviderKeyRecord = {
  /** The variable the key is injected as. */
  env: string;
  /** Keychain account; derived from the agent and the variable. */
  account: string;
};

export type ProviderEnvRecord = {
  /** The variable name the agent receives. */
  name: string;
  /** Keychain account; derived from the agent and the name. */
  account: string;
};

const PROVIDER_ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Only a record whose account matches agent + env can point the spawn path at a secret. */
function parseProviderKeys(value: unknown): Record<string, ProviderKeyRecord> {
  if (typeof value !== "object" || value === null) return {};
  const out: Record<string, ProviderKeyRecord> = {};
  for (const [agent, entry] of Object.entries(value)) {
    if (typeof entry !== "object" || entry === null) continue;
    const env = (entry as { env?: unknown }).env;
    const account = (entry as { account?: unknown }).account;
    if (typeof env !== "string" || !PROVIDER_ENV_NAME.test(env)) continue;
    if (account !== `provider:${agent}:${env}`) continue;
    out[agent] = { env, account };
  }
  return out;
}

/** Provider-scoped variables, each a keychain reference; values never reach settings. */
function parseProviderEnv(value: unknown): Record<string, ProviderEnvRecord[]> {
  if (typeof value !== "object" || value === null) return {};
  const out: Record<string, ProviderEnvRecord[]> = {};
  for (const [agent, entries] of Object.entries(value)) {
    if (!Array.isArray(entries)) continue;
    const vars: ProviderEnvRecord[] = [];
    for (const entry of entries) {
      if (typeof entry !== "object" || entry === null) continue;
      const name = (entry as { name?: unknown }).name;
      const account = (entry as { account?: unknown }).account;
      if (typeof name !== "string" || !PROVIDER_ENV_NAME.test(name)) continue;
      if (account !== `provider-env:${agent}:${name}`) continue;
      if (vars.some((variable) => variable.name === name)) continue;
      vars.push({ name, account });
      if (vars.length >= 32) break;
    }
    if (vars.length > 0) out[agent] = vars;
  }
  return out;
}

function parseGlobalEnv(value: unknown): ProviderEnvRecord[] {
  if (!Array.isArray(value)) return [];
  const vars: ProviderEnvRecord[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const name = (entry as { name?: unknown }).name;
    const account = (entry as { account?: unknown }).account;
    if (typeof name !== "string" || !PROVIDER_ENV_NAME.test(name)) continue;
    if (account !== `global-env:${name}`) continue;
    if (vars.some((variable) => variable.name === name)) continue;
    vars.push({ name, account });
    if (vars.length >= 32) break;
  }
  return vars;
}

function parseAccountPool(value: unknown): Record<string, boolean> {
  if (typeof value !== "object" || value === null) return {};
  const out: Record<string, boolean> = {};
  for (const [agent, enabled] of Object.entries(value)) {
    if (enabled === true) out[agent] = true;
  }
  return out;
}

function parseAccountHolds(
  value: unknown,
  now = Date.now(),
): Record<string, AccountHold> {
  if (typeof value !== "object" || value === null) return {};
  const out: Record<string, AccountHold> = {};
  for (const [profileId, entry] of Object.entries(value)) {
    if (typeof entry !== "object" || entry === null) continue;
    const until = (entry as { until?: unknown }).until;
    const reason = (entry as { reason?: unknown }).reason;
    if (typeof until !== "number" || !Number.isFinite(until) || until <= now) {
      continue;
    }
    if (typeof reason !== "string") continue;
    out[profileId] = { until, reason: reason.slice(0, 500) };
    if (Object.keys(out).length >= 64) break;
  }
  return out;
}

function parseAccountUsage(
  value: unknown,
  now = Date.now(),
): Record<string, AccountUsageSnapshot> {
  if (typeof value !== "object" || value === null) return {};
  const out: Record<string, AccountUsageSnapshot> = {};
  for (const [profileId, entry] of Object.entries(value)) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const checkedAt = record.checkedAt;
    const status = record.status;
    const plan = record.plan;
    const message = record.message;
    const windows = record.windows;
    if (
      typeof checkedAt !== "number" ||
      !Number.isFinite(checkedAt) ||
      checkedAt <= now - 86_400_000 ||
      typeof status !== "string" ||
      status.length === 0 ||
      status.length > 32 ||
      !Array.isArray(windows)
    ) {
      continue;
    }
    const parsedWindows = windows.flatMap((window) => {
      if (typeof window !== "object" || window === null) return [];
      const item = window as Record<string, unknown>;
      const label = item.label;
      const usedPercent = item.usedPercent;
      const resetsAt = item.resetsAt;
      if (
        typeof label !== "string" ||
        label.length === 0 ||
        label.length > 64
      ) {
        return [];
      }
      if (
        typeof usedPercent !== "number" ||
        !Number.isFinite(usedPercent) ||
        usedPercent < 0 ||
        usedPercent > 100
      ) {
        return [];
      }
      if (
        resetsAt !== null &&
        (typeof resetsAt !== "string" || resetsAt.length > 40)
      ) {
        return [];
      }
      return [
        {
          label,
          usedPercent,
          resetsAt: typeof resetsAt === "string" ? resetsAt : null,
        },
      ];
    });
    out[profileId] = {
      checkedAt,
      status,
      message: typeof message === "string" ? message.slice(0, 500) : null,
      plan: typeof plan === "string" ? plan.slice(0, 64) : null,
      windows: parsedWindows.slice(0, 16),
    };
    if (Object.keys(out).length >= 64) break;
  }
  return out;
}

function parseModelHealth(
  value: unknown,
  now = Date.now(),
): Record<string, ModelHealthEntry> {
  if (typeof value !== "object" || value === null) return {};
  const out: Record<string, ModelHealthEntry> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const failures = record.failures;
    const pausedUntil = record.pausedUntil;
    const lastFailureAt = record.lastFailureAt;
    if (
      typeof failures !== "number" ||
      !Number.isInteger(failures) ||
      failures < 0 ||
      failures > 100 ||
      typeof pausedUntil !== "number" ||
      !Number.isFinite(pausedUntil) ||
      pausedUntil < 0 ||
      typeof lastFailureAt !== "number" ||
      !Number.isFinite(lastFailureAt)
    ) {
      continue;
    }
    if (pausedUntil <= now && lastFailureAt < now - 7 * 86_400_000) continue;
    out[key] = { failures, pausedUntil, lastFailureAt };
    if (Object.keys(out).length >= 64) break;
  }
  return out;
}

function parseStringMap(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null) return {};
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string" && entry) out[key] = entry;
  }
  return out;
}

export function parseAgentId(value: unknown): AgentId | null {
  if (value === "pi") return value;
  if (isAcpAgentId(value)) return value;
  if (typeof value === "string" && REGISTRY_AGENT_ID.test(value)) return value;
  return null;
}

export type Preferences = {
  theme: ThemePref;
  themeId: string;
  lastProjectRoot: string | null;
  /** Open projects, each with its own root and workspace. */
  projects: ProjectEntry[];
  /** The project whose root drives the explorer and path-scoped surfaces. */
  activeProjectId: string | null;
  backgroundKind: BackgroundKind;
  backgroundImageId: string | null;
  backgroundOpacity: number;
  backgroundBlur: number;
  editorTheme: EditorThemeId;
  autostart: boolean;
  vimMode: boolean;
  showHidden: boolean;
  terminalWebglEnabled: boolean;
  terminalFontFamily: string;
  terminalLetterSpacing: number;
  terminalFontSize: number;
  terminalScrollback: number;
  zoomLevel: number;
  agentNotifications: boolean;
  agentPanelAgent: AgentId;
  acpAdditionalDirectories: string[];
  petId: string | null;
  shortcuts: Record<ShortcutId, KeyBinding[]>;
  editorAutoSave: boolean;
  editorAutoSaveDelay: number;
  editorFormatOnSave: boolean;
  editorInlineDiagnostics: boolean;
  acpRuntimeMode: Record<string, AgniRuntimeMode>;
  installedAcpAgents: InstalledAcpAgent[];
  agentProfiles: AgentProfile[];
  /** Default profile id per agent. */
  agentDefaultProfile: Record<string, string>;
  /** Provider-wide API key reference per agent. The value lives in the keychain. */
  providerKeys: Record<string, ProviderKeyRecord>;
  /** Provider-wide environment variables, also keychain references. */
  providerEnv: Record<string, ProviderEnvRecord[]>;
  /** Variables added to every ACP harness, also keychain references. */
  globalEnv: ProviderEnvRecord[];
  /** Per-agent account pooling for new threads. */
  accountPool: Record<string, boolean>;
  /** Current limit holds by profile id; expired entries are dropped on load. */
  accountHolds: Record<string, AccountHold>;
  /** Last read of each Claude account's usage windows; current values only. */
  accountUsage: Record<string, AccountUsageSnapshot>;
  /** Consecutive harness failures and pauses per agent:model. */
  modelHealth: Record<string, ModelHealthEntry>;
  /** Open agent sessions, restored on launch. */
  agentSessions: AgentSessionsPref;
  /** Last model catalog reported per harness account (`agent:profileId`). */
  agentModelCatalog: Record<string, ModelCatalogEntry>;
  /** Last model the user picked per harness account. */
  agentModel: Record<string, string>;
  /** Full-workspace agent surface or the compact right dock. */
  agentPanelMode: AgentPanelMode;
  promptSounds: PromptSoundPref;
  promptHistoryEnabled: boolean;
  /** Run the checkout's own fast check after a clean turn. */
  postTurnCheck: boolean;
  /** Expose Agni to agents it launches as MCP tools (`agni_*`). */
  agentBridgeTools: boolean;
};

const STORE_PATH = "agni-settings.json";
const KEY_THEME = "theme";
const KEY_THEME_ID = "themeId";
const KEY_LAST_PROJECT_ROOT = "lastProjectRoot";
const KEY_PROJECTS = "projects";
const KEY_ACTIVE_PROJECT_ID = "activeProjectId";
const KEY_BG_KIND = "backgroundKind";
const KEY_BG_IMAGE_ID = "backgroundImageId";
const KEY_BG_OPACITY = "backgroundOpacity";
const KEY_BG_BLUR = "backgroundBlur";
const KEY_EDITOR_THEME = "editorTheme";
const KEY_AUTOSTART = "autostart";
const KEY_VIM_MODE = "vimMode";
const KEY_SHOW_HIDDEN = "showHidden";
const LEGACY_KEY_SHOW_HIDDEN_DIRS = "showHiddenDirectories";
const KEY_TERMINAL_WEBGL_ENABLED = "terminalWebglEnabled";
const KEY_TERMINAL_FONT_FAMILY = "terminalFontFamily";
const KEY_TERMINAL_LETTER_SPACING = "terminalLetterSpacing";
const KEY_TERMINAL_FONT_SIZE = "terminalFontSize";
const KEY_TERMINAL_SCROLLBACK = "terminalScrollback";
const KEY_ZOOM_LEVEL = "zoomLevel";
const KEY_AGENT_NOTIFICATIONS = "agentNotifications";
const KEY_AGENT_PANEL_AGENT = "agentPanelAgent";
const KEY_ACP_ADDITIONAL_DIRECTORIES = "acpAdditionalDirectories";
const KEY_PET_ID = "petId";
const KEY_SHORTCUTS = "shortcuts";
const KEY_EDITOR_AUTO_SAVE = "editorAutoSave";
const KEY_EDITOR_AUTO_SAVE_DELAY = "editorAutoSaveDelay";
const KEY_EDITOR_FORMAT_ON_SAVE = "editorFormatOnSave";
const KEY_EDITOR_INLINE_DIAGNOSTICS = "editorInlineDiagnostics";
const KEY_ACP_RUNTIME_MODE = "acpRuntimeMode";
const KEY_INSTALLED_ACP_AGENTS = "installedAcpAgents";
const KEY_AGENT_PROFILES = "agentProfiles";
const KEY_AGENT_DEFAULT_PROFILE = "agentDefaultProfile";
const KEY_PROVIDER_KEYS = "providerKeys";
const KEY_PROVIDER_ENV = "providerEnv";
const KEY_GLOBAL_ENV = "globalEnv";
const KEY_ACCOUNT_POOL = "accountPool";
const KEY_ACCOUNT_HOLDS = "accountHolds";
const KEY_ACCOUNT_USAGE = "accountUsage";
const KEY_MODEL_HEALTH = "modelHealth";
const KEY_AGENT_SESSIONS = "agentSessions";
const KEY_AGENT_MODEL_CATALOG = "agentModelCatalog";
const KEY_AGENT_MODEL = "agentModel";
const KEY_AGENT_PANEL_MODE = "agentPanelMode";
const KEY_PROMPT_SOUNDS = "promptSounds";
const KEY_PROMPT_HISTORY_ENABLED = "promptHistoryEnabled";
const KEY_POST_TURN_CHECK = "postTurnCheck";
const KEY_AGENT_BRIDGE_TOOLS = "agentBridgeTools";

export const TERMINAL_FONT_SIZE_DEFAULT = 14;
export const TERMINAL_FONT_SIZE_MIN = 8;
export const TERMINAL_FONT_SIZE_MAX = 32;

export const TERMINAL_FONT_SIZES = [
  10, 12, 13, 14, 15, 16, 18, 20, 22, 24,
] as const;

export const TERMINAL_SCROLLBACK_DEFAULT = 2000;
export const TERMINAL_SCROLLBACK_MIN = 200;
export const TERMINAL_SCROLLBACK_MAX = 50_000;
export const TERMINAL_SCROLLBACK_PRESETS = [
  500, 1000, 2000, 5000, 10_000, 25_000,
] as const;

export const DEFAULT_PREFERENCES: Preferences = {
  theme: "system",
  themeId: DEFAULT_THEME_ID,
  lastProjectRoot: null,
  projects: [],
  activeProjectId: null,
  backgroundKind: "none",
  backgroundImageId: null,
  backgroundOpacity: 0.5,
  backgroundBlur: 0,
  editorTheme: "atomone",
  autostart: false,
  vimMode: false,
  showHidden: false,
  terminalWebglEnabled: true,
  terminalFontFamily: "",
  terminalLetterSpacing: 0,
  terminalFontSize: TERMINAL_FONT_SIZE_DEFAULT,
  terminalScrollback: TERMINAL_SCROLLBACK_DEFAULT,
  zoomLevel: 1.0,
  agentNotifications: true,
  agentPanelAgent: "pi",
  acpAdditionalDirectories: [],
  petId: null,
  shortcuts: {} as Record<ShortcutId, KeyBinding[]>,
  editorAutoSave: false,
  editorAutoSaveDelay: 1000,
  editorFormatOnSave: false,
  editorInlineDiagnostics: false,
  acpRuntimeMode: {},
  installedAcpAgents: [],
  agentProfiles: [],
  agentDefaultProfile: {},
  providerKeys: {},
  providerEnv: {},
  globalEnv: [],
  accountPool: {},
  accountHolds: {},
  accountUsage: {},
  modelHealth: {},
  agentSessions: EMPTY_AGENT_SESSIONS,
  agentModelCatalog: {},
  agentModel: {},
  agentPanelMode: "focus",
  promptSounds: "off",
  promptHistoryEnabled: true,
  postTurnCheck: false,
  agentBridgeTools: false,
};

const store = new LazyStore(STORE_PATH, { defaults: {}, autoSave: 200 });

const PREFS_CHANGED_EVENT = "agni://prefs-changed";

async function writePref<T>(key: string, value: T): Promise<void> {
  await store.set(key, value);
  await store.save();
  await emit(PREFS_CHANGED_EVENT, { key, value });
}

export async function loadPreferences(): Promise<Preferences> {
  const entries = await store.entries();
  const map = new Map<string, unknown>(entries);
  const get = <T>(k: string): T | undefined => map.get(k) as T | undefined;
  return {
    theme: get<ThemePref>(KEY_THEME) ?? DEFAULT_PREFERENCES.theme,
    themeId: get<string>(KEY_THEME_ID) ?? DEFAULT_PREFERENCES.themeId,
    lastProjectRoot:
      get<string | null>(KEY_LAST_PROJECT_ROOT) ??
      DEFAULT_PREFERENCES.lastProjectRoot,
    projects: parseProjects(get<unknown>(KEY_PROJECTS)),
    activeProjectId:
      get<string | null>(KEY_ACTIVE_PROJECT_ID) ??
      DEFAULT_PREFERENCES.activeProjectId,
    backgroundKind:
      get<BackgroundKind>(KEY_BG_KIND) ?? DEFAULT_PREFERENCES.backgroundKind,
    backgroundImageId:
      get<string | null>(KEY_BG_IMAGE_ID) ??
      DEFAULT_PREFERENCES.backgroundImageId,
    backgroundOpacity: clampBgOpacity(
      get<number>(KEY_BG_OPACITY) ?? DEFAULT_PREFERENCES.backgroundOpacity,
    ),
    backgroundBlur: clampBlur(
      get<number>(KEY_BG_BLUR) ?? DEFAULT_PREFERENCES.backgroundBlur,
    ),
    editorTheme:
      get<EditorThemeId>(KEY_EDITOR_THEME) ?? DEFAULT_PREFERENCES.editorTheme,
    autostart: get<boolean>(KEY_AUTOSTART) ?? DEFAULT_PREFERENCES.autostart,
    vimMode: get<boolean>(KEY_VIM_MODE) ?? DEFAULT_PREFERENCES.vimMode,
    showHidden:
      get<boolean>(KEY_SHOW_HIDDEN) ??
      get<boolean>(LEGACY_KEY_SHOW_HIDDEN_DIRS) ??
      DEFAULT_PREFERENCES.showHidden,
    terminalWebglEnabled:
      get<boolean>(KEY_TERMINAL_WEBGL_ENABLED) ??
      DEFAULT_PREFERENCES.terminalWebglEnabled,
    terminalFontFamily:
      get<string>(KEY_TERMINAL_FONT_FAMILY) ??
      DEFAULT_PREFERENCES.terminalFontFamily,
    terminalLetterSpacing:
      get<number>(KEY_TERMINAL_LETTER_SPACING) ??
      DEFAULT_PREFERENCES.terminalLetterSpacing,
    terminalFontSize:
      get<number>(KEY_TERMINAL_FONT_SIZE) ??
      DEFAULT_PREFERENCES.terminalFontSize,
    terminalScrollback: clampScrollback(
      get<number>(KEY_TERMINAL_SCROLLBACK) ??
        DEFAULT_PREFERENCES.terminalScrollback,
    ),
    zoomLevel: get<number>(KEY_ZOOM_LEVEL) ?? DEFAULT_PREFERENCES.zoomLevel,
    agentNotifications:
      get<boolean>(KEY_AGENT_NOTIFICATIONS) ??
      DEFAULT_PREFERENCES.agentNotifications,
    agentPanelAgent:
      parseAgentId(get<unknown>(KEY_AGENT_PANEL_AGENT)) ??
      DEFAULT_PREFERENCES.agentPanelAgent,
    acpAdditionalDirectories: parseDirectoryList(
      get<unknown>(KEY_ACP_ADDITIONAL_DIRECTORIES),
    ),
    petId: get<string | null>(KEY_PET_ID) ?? DEFAULT_PREFERENCES.petId,
    shortcuts:
      get<Record<ShortcutId, KeyBinding[]>>(KEY_SHORTCUTS) ??
      DEFAULT_PREFERENCES.shortcuts,
    editorAutoSave:
      get<boolean>(KEY_EDITOR_AUTO_SAVE) ?? DEFAULT_PREFERENCES.editorAutoSave,
    editorAutoSaveDelay: clampAutoSaveDelay(
      get<number>(KEY_EDITOR_AUTO_SAVE_DELAY) ??
        DEFAULT_PREFERENCES.editorAutoSaveDelay,
    ),
    editorFormatOnSave:
      get<boolean>(KEY_EDITOR_FORMAT_ON_SAVE) ??
      DEFAULT_PREFERENCES.editorFormatOnSave,
    editorInlineDiagnostics:
      get<boolean>(KEY_EDITOR_INLINE_DIAGNOSTICS) ??
      DEFAULT_PREFERENCES.editorInlineDiagnostics,
    acpRuntimeMode: parseRuntimeModeMap(get<unknown>(KEY_ACP_RUNTIME_MODE)),
    installedAcpAgents: parseInstalledAcpAgents(
      get<unknown>(KEY_INSTALLED_ACP_AGENTS),
    ),
    agentProfiles: parseAgentProfiles(get<unknown>(KEY_AGENT_PROFILES)),
    agentDefaultProfile: parseStringMap(
      get<unknown>(KEY_AGENT_DEFAULT_PROFILE),
    ),
    providerKeys: parseProviderKeys(get<unknown>(KEY_PROVIDER_KEYS)),
    providerEnv: parseProviderEnv(get<unknown>(KEY_PROVIDER_ENV)),
    globalEnv: parseGlobalEnv(get<unknown>(KEY_GLOBAL_ENV)),
    accountPool: parseAccountPool(get<unknown>(KEY_ACCOUNT_POOL)),
    accountHolds: parseAccountHolds(get<unknown>(KEY_ACCOUNT_HOLDS)),
    accountUsage: parseAccountUsage(get<unknown>(KEY_ACCOUNT_USAGE)),
    modelHealth: parseModelHealth(get<unknown>(KEY_MODEL_HEALTH)),
    agentSessions: parseAgentSessions(get<unknown>(KEY_AGENT_SESSIONS)),
    agentModelCatalog: parseModelCatalog(get<unknown>(KEY_AGENT_MODEL_CATALOG)),
    agentModel: parseModelPreferences(get<unknown>(KEY_AGENT_MODEL)),
    agentPanelMode:
      get<unknown>(KEY_AGENT_PANEL_MODE) === "dock" ? "dock" : "focus",
    promptSounds:
      parsePromptSound(get<unknown>(KEY_PROMPT_SOUNDS)) ??
      DEFAULT_PREFERENCES.promptSounds,
    promptHistoryEnabled:
      get<boolean>(KEY_PROMPT_HISTORY_ENABLED) ??
      DEFAULT_PREFERENCES.promptHistoryEnabled,
    postTurnCheck:
      get<boolean>(KEY_POST_TURN_CHECK) ?? DEFAULT_PREFERENCES.postTurnCheck,
    agentBridgeTools:
      get<boolean>(KEY_AGENT_BRIDGE_TOOLS) ??
      DEFAULT_PREFERENCES.agentBridgeTools,
  };
}

export async function setTheme(value: ThemePref): Promise<void> {
  await writePref(KEY_THEME, value);
}

export async function setThemeId(value: string): Promise<void> {
  await writePref(KEY_THEME_ID, value);
}

export async function setLastProjectRoot(value: string | null): Promise<void> {
  await writePref(KEY_LAST_PROJECT_ROOT, value);
}

export async function setProjects(value: ProjectEntry[]): Promise<void> {
  await writePref(KEY_PROJECTS, value);
}

export async function setActiveProjectId(value: string | null): Promise<void> {
  await writePref(KEY_ACTIVE_PROJECT_ID, value);
}

export const BG_OPACITY_RENDER_FACTOR = 0.5;

function clampBgOpacity(v: number): number {
  if (!Number.isFinite(v)) return 0.7;
  return Math.min(1, Math.max(0, v));
}

function clampBlur(v: number): number {
  if (!Number.isFinite(v)) return 16;
  return Math.min(64, Math.max(0, Math.round(v)));
}

export async function setBackgroundKind(value: BackgroundKind): Promise<void> {
  await writePref(KEY_BG_KIND, value);
}

export async function setBackgroundImageId(
  value: string | null,
): Promise<void> {
  await writePref(KEY_BG_IMAGE_ID, value);
}

export async function setBackgroundOpacity(value: number): Promise<void> {
  await writePref(KEY_BG_OPACITY, clampBgOpacity(value));
}

export async function setBackgroundBlur(value: number): Promise<void> {
  await writePref(KEY_BG_BLUR, clampBlur(value));
}

export async function setEditorTheme(value: EditorThemeId): Promise<void> {
  await writePref(KEY_EDITOR_THEME, value);
}

export async function setAutostart(value: boolean): Promise<void> {
  await writePref(KEY_AUTOSTART, value);
}

export async function setVimMode(value: boolean): Promise<void> {
  await writePref(KEY_VIM_MODE, value);
}

export async function setShowHidden(value: boolean): Promise<void> {
  await writePref(KEY_SHOW_HIDDEN, value);
}

export async function setTerminalWebglEnabled(value: boolean): Promise<void> {
  await writePref(KEY_TERMINAL_WEBGL_ENABLED, value);
}

export async function setTerminalFontFamily(value: string): Promise<void> {
  await writePref(KEY_TERMINAL_FONT_FAMILY, value.trim());
}

export async function setTerminalLetterSpacing(value: number): Promise<void> {
  const clamped = Number.isFinite(value)
    ? Math.max(-10, Math.min(10, Math.round(value)))
    : 0;
  await writePref(KEY_TERMINAL_LETTER_SPACING, clamped);
}

export async function setTerminalFontSize(value: number): Promise<void> {
  const clamped = Number.isFinite(value)
    ? Math.min(
        TERMINAL_FONT_SIZE_MAX,
        Math.max(TERMINAL_FONT_SIZE_MIN, Math.round(value)),
      )
    : TERMINAL_FONT_SIZE_DEFAULT;
  await writePref(KEY_TERMINAL_FONT_SIZE, clamped);
}

function clampScrollback(value: number): number {
  if (!Number.isFinite(value)) return TERMINAL_SCROLLBACK_DEFAULT;
  return Math.min(
    TERMINAL_SCROLLBACK_MAX,
    Math.max(TERMINAL_SCROLLBACK_MIN, Math.round(value)),
  );
}

export async function setTerminalScrollback(value: number): Promise<void> {
  await writePref(KEY_TERMINAL_SCROLLBACK, clampScrollback(value));
}

export async function setZoomLevel(value: number): Promise<void> {
  await writePref(KEY_ZOOM_LEVEL, value);
}

function clampAutoSaveDelay(v: number): number {
  if (!Number.isFinite(v)) return 1000;
  return Math.min(60000, Math.max(100, Math.round(v)));
}

export async function setEditorAutoSave(value: boolean): Promise<void> {
  await writePref(KEY_EDITOR_AUTO_SAVE, value);
}

export async function setEditorAutoSaveDelay(value: number): Promise<void> {
  await writePref(KEY_EDITOR_AUTO_SAVE_DELAY, clampAutoSaveDelay(value));
}

export async function setEditorFormatOnSave(value: boolean): Promise<void> {
  await writePref(KEY_EDITOR_FORMAT_ON_SAVE, value);
}

export async function setEditorInlineDiagnostics(
  value: boolean,
): Promise<void> {
  await writePref(KEY_EDITOR_INLINE_DIAGNOSTICS, value);
}

export async function setAgentNotifications(value: boolean): Promise<void> {
  await writePref(KEY_AGENT_NOTIFICATIONS, value);
}

export async function setAgentPanelAgent(value: AgentId): Promise<void> {
  await writePref(KEY_AGENT_PANEL_AGENT, value);
}

export async function setAcpAdditionalDirectories(
  value: string[],
): Promise<void> {
  await writePref(KEY_ACP_ADDITIONAL_DIRECTORIES, parseDirectoryList(value));
}

export async function setAcpRuntimeMode(
  agentId: string,
  mode: AgniRuntimeMode,
): Promise<void> {
  const current = parseRuntimeModeMap(
    await store.get<unknown>(KEY_ACP_RUNTIME_MODE),
  );
  await writePref(KEY_ACP_RUNTIME_MODE, { ...current, [agentId]: mode });
}

export async function setInstalledAcpAgents(
  value: InstalledAcpAgent[],
): Promise<void> {
  await writePref(KEY_INSTALLED_ACP_AGENTS, parseInstalledAcpAgents(value));
}

export async function setProviderKeys(
  value: Record<string, ProviderKeyRecord>,
): Promise<void> {
  await writePref(KEY_PROVIDER_KEYS, parseProviderKeys(value));
}

export async function setProviderEnv(
  value: Record<string, ProviderEnvRecord[]>,
): Promise<void> {
  await writePref(KEY_PROVIDER_ENV, parseProviderEnv(value));
}

export async function setGlobalEnv(value: ProviderEnvRecord[]): Promise<void> {
  await writePref(KEY_GLOBAL_ENV, parseGlobalEnv(value));
}

export async function setAccountPool(
  agent: string,
  enabled: boolean,
): Promise<void> {
  const current = parseAccountPool(await store.get<unknown>(KEY_ACCOUNT_POOL));
  const next = { ...current };
  if (enabled) next[agent] = true;
  else delete next[agent];
  await writePref(KEY_ACCOUNT_POOL, next);
}

export async function setAccountHold(
  profileId: string,
  hold: AccountHold | null,
): Promise<void> {
  const current = parseAccountHolds(
    await store.get<unknown>(KEY_ACCOUNT_HOLDS),
  );
  const next = { ...current };
  if (hold && hold.until > Date.now()) {
    next[profileId] = {
      until: hold.until,
      reason: hold.reason.slice(0, 500),
    };
  } else {
    delete next[profileId];
  }
  await writePref(KEY_ACCOUNT_HOLDS, next);
}

export async function setAccountUsage(
  profileId: string,
  usage: AccountUsageSnapshot | null,
): Promise<void> {
  const current = parseAccountUsage(
    await store.get<unknown>(KEY_ACCOUNT_USAGE),
  );
  const next = { ...current };
  if (usage) next[profileId] = usage;
  else delete next[profileId];
  await writePref(KEY_ACCOUNT_USAGE, next);
}

export async function setModelHealth(
  key: string,
  entry: ModelHealthEntry | null,
): Promise<void> {
  const current = parseModelHealth(await store.get<unknown>(KEY_MODEL_HEALTH));
  const next = { ...current };
  if (entry) next[key] = entry;
  else delete next[key];
  await writePref(KEY_MODEL_HEALTH, next);
}

export async function setAgentProfiles(value: AgentProfile[]): Promise<void> {
  await writePref(KEY_AGENT_PROFILES, parseAgentProfiles(value));
}

export async function setAgentDefaultProfile(
  agent: string,
  profileId: string | null,
): Promise<void> {
  const current = parseStringMap(
    await store.get<unknown>(KEY_AGENT_DEFAULT_PROFILE),
  );
  const next = { ...current };
  if (profileId) next[agent] = profileId;
  else delete next[agent];
  await writePref(KEY_AGENT_DEFAULT_PROFILE, next);
}

export async function setAgentSessions(
  value: AgentSessionsPref,
): Promise<void> {
  await writePref(KEY_AGENT_SESSIONS, parseAgentSessions(value));
}

/** Remember the models a harness reported, keyed by agent and account. */
export async function setAgentModelCatalog(
  key: string,
  models: CatalogModel[],
): Promise<void> {
  const current = parseModelCatalog(
    await store.get<unknown>(KEY_AGENT_MODEL_CATALOG),
  );
  await writePref(KEY_AGENT_MODEL_CATALOG, {
    ...current,
    [key]: mergeModelCatalog(current[key], models),
  });
}

/** Remember the model the user picked for a harness account. */
export async function setAgentModel(
  key: string,
  modelId: string | null,
): Promise<void> {
  const current = parseModelPreferences(
    await store.get<unknown>(KEY_AGENT_MODEL),
  );
  const next = { ...current };
  if (modelId) next[key] = modelId;
  else delete next[key];
  await writePref(KEY_AGENT_MODEL, next);
}

export async function setAgentPanelMode(value: AgentPanelMode): Promise<void> {
  await writePref(KEY_AGENT_PANEL_MODE, value === "dock" ? "dock" : "focus");
}

export async function setPromptSounds(value: PromptSoundPref): Promise<void> {
  await writePref(KEY_PROMPT_SOUNDS, value);
}

export async function setPostTurnCheck(value: boolean): Promise<void> {
  await writePref(KEY_POST_TURN_CHECK, value);
}

export async function setPromptHistoryEnabled(value: boolean): Promise<void> {
  await writePref(KEY_PROMPT_HISTORY_ENABLED, value);
}

export async function setAgentBridgeTools(value: boolean): Promise<void> {
  await writePref(KEY_AGENT_BRIDGE_TOOLS, value);
}

export async function setPetId(value: string | null): Promise<void> {
  await writePref(KEY_PET_ID, value);
}

export async function setShortcuts(
  value: Record<ShortcutId, KeyBinding[]> | {},
): Promise<void> {
  await writePref(KEY_SHORTCUTS, value);
}

export async function resetShortcuts(): Promise<void> {
  await writePref(KEY_SHORTCUTS, DEFAULT_PREFERENCES.shortcuts);
}

export type PrefKey = keyof Preferences;

export async function onPreferencesChange(
  cb: (key: PrefKey, value: unknown) => void,
): Promise<UnlistenFn> {
  const map: Record<string, PrefKey> = {
    [KEY_THEME]: "theme",
    [KEY_THEME_ID]: "themeId",
    [KEY_LAST_PROJECT_ROOT]: "lastProjectRoot",
    [KEY_PROJECTS]: "projects",
    [KEY_ACTIVE_PROJECT_ID]: "activeProjectId",
    [KEY_BG_KIND]: "backgroundKind",
    [KEY_BG_IMAGE_ID]: "backgroundImageId",
    [KEY_BG_OPACITY]: "backgroundOpacity",
    [KEY_BG_BLUR]: "backgroundBlur",
    [KEY_EDITOR_THEME]: "editorTheme",
    [KEY_AUTOSTART]: "autostart",
    [KEY_VIM_MODE]: "vimMode",
    [KEY_SHOW_HIDDEN]: "showHidden",
    [KEY_TERMINAL_WEBGL_ENABLED]: "terminalWebglEnabled",
    [KEY_TERMINAL_FONT_FAMILY]: "terminalFontFamily",
    [KEY_TERMINAL_LETTER_SPACING]: "terminalLetterSpacing",
    [KEY_TERMINAL_FONT_SIZE]: "terminalFontSize",
    [KEY_TERMINAL_SCROLLBACK]: "terminalScrollback",
    [KEY_ZOOM_LEVEL]: "zoomLevel",
    [KEY_AGENT_NOTIFICATIONS]: "agentNotifications",
    [KEY_AGENT_PANEL_AGENT]: "agentPanelAgent",
    [KEY_ACP_ADDITIONAL_DIRECTORIES]: "acpAdditionalDirectories",
    [KEY_PET_ID]: "petId",
    [KEY_SHORTCUTS]: "shortcuts",
    [KEY_EDITOR_AUTO_SAVE]: "editorAutoSave",
    [KEY_EDITOR_AUTO_SAVE_DELAY]: "editorAutoSaveDelay",
    [KEY_EDITOR_FORMAT_ON_SAVE]: "editorFormatOnSave",
    [KEY_EDITOR_INLINE_DIAGNOSTICS]: "editorInlineDiagnostics",
    [KEY_ACP_RUNTIME_MODE]: "acpRuntimeMode",
    [KEY_INSTALLED_ACP_AGENTS]: "installedAcpAgents",
    [KEY_AGENT_PROFILES]: "agentProfiles",
    [KEY_AGENT_DEFAULT_PROFILE]: "agentDefaultProfile",
    [KEY_PROVIDER_KEYS]: "providerKeys",
    [KEY_PROVIDER_ENV]: "providerEnv",
    [KEY_GLOBAL_ENV]: "globalEnv",
    [KEY_ACCOUNT_POOL]: "accountPool",
    [KEY_ACCOUNT_HOLDS]: "accountHolds",
    [KEY_ACCOUNT_USAGE]: "accountUsage",
    [KEY_MODEL_HEALTH]: "modelHealth",
    [KEY_AGENT_SESSIONS]: "agentSessions",
    [KEY_AGENT_MODEL_CATALOG]: "agentModelCatalog",
    [KEY_AGENT_MODEL]: "agentModel",
    [KEY_AGENT_PANEL_MODE]: "agentPanelMode",
    [KEY_PROMPT_SOUNDS]: "promptSounds",
    [KEY_PROMPT_HISTORY_ENABLED]: "promptHistoryEnabled",
    [KEY_POST_TURN_CHECK]: "postTurnCheck",
    [KEY_AGENT_BRIDGE_TOOLS]: "agentBridgeTools",
  };
  const unsubLocal = await store.onChange<unknown>((key, value) => {
    const mapped = map[key];
    if (mapped) cb(mapped, value);
  });
  const unsubEvent = await listen<{ key: string; value: unknown }>(
    PREFS_CHANGED_EVENT,
    (e) => {
      const mapped = map[e.payload.key];
      if (mapped) cb(mapped, e.payload.value);
    },
  );
  return () => {
    unsubLocal();
    unsubEvent();
  };
}
