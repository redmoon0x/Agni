# AGNI.md

`AGNI.md` in the workspace root is intended as agent memory, the same convention as `AGENTS.md` / `CLAUDE.md`. Agni itself does not read or inject it: each harness loads its own memory files, and Agni sends nothing. This file is also the project's living architecture doc, read it before making changes.

## Project

**Agni** — fast, lightweight terminal emulator. Tauri 2 + Rust (`portable-pty`) backend, React 19 + TypeScript + xterm.js (webgl) client.

- Bundle id: `app.agni.desktop` (`src-tauri/tauri.conf.json`)
- Package manager: **pnpm**
- Platforms: macOS, Linux, Windows
- Frontend checks: `pnpm lint`, `pnpm check-types`, `pnpm test`
- Rust checks: `cd src-tauri && cargo clippy && cargo test --locked`

## Quality bar

- **Correctness**: edge cases, failure modes, concurrent access.
- **Performance**: ultra-lightweight. Unused features consume zero resources.
- **Security**: validate at every boundary (IPC, fs, network).
- **UI/UX**: polished, professional. Every state and detail considered.
- **Architecture**: new or changed logic lives in pure, dependency-light functions; tauri commands and React components stay thin.

Verify before claiming done: `pnpm lint`, `pnpm check-types`, `pnpm test`, `cargo clippy`, `cargo test --locked`.

## Conventions

- **Comments**: default to none, the code should explain itself. If needed, 1-2 lines on *why*, never *what*.
- **No em-dash** anywhere: code, comments, commits, docs.
- **No emojis** anywhere.
- **Imports**: always `@/...` on the frontend, never relative across modules.
- **pnpm only**, never npm/npx/yarn.

## Architecture

### Two-process model

**Rust (`src-tauri/`)** owns all OS access. The webview never touches the FS, processes, or shells directly — everything goes through `invoke()` calls to commands registered in `src-tauri/src/lib.rs`:

- `pty::pty_*` — long-lived interactive PTY sessions (xterm ↔ portable-pty), managed by `PtyState` (`RwLock<HashMap<id, Session>>`). Output streams via a Tauri `Channel<PtyEvent>`.
- `fs::tree::*`, `fs::file::*`, `fs::mutate::*`: file explorer + editor IO. `fs_folder_context` walks a bounded, shallow tree (3 levels, 240 entries, hidden and build folders skipped) for folder context attachments.
- `fs::search::*`, `fs::grep::*`: fuzzy file finder + content search (powered by `ignore` + `grep-*` crates).
- `fs::replace::fs_replace`: project-wide regex replace. `dryRun` previews matches, apply writes atomically and emits `fs:file-written` so open editors reload.
- `git::commands::*`: full source-control surface. All gated through the workspace authorization registry. `worktree_create` / `worktree_status` / `worktree_remove` / `worktree_prune` (`git/worktree.rs`) keep worktrees at `<repo>-worktrees/<branch>`; removal never forces, refuses a dirty checkout, and deletes the branch only when already merged.
- `github::*`: GitHub via the user's own `gh` CLI login, never a token Agni stores. `github_available` probes install/auth, `github_pr_status` reads the branch's PR and check rollup (`gh pr view --json`), and `github_pr_create` opens a PR. `gh` runs with no shell, bounded output and a 25s timeout; repo roots are authorized first.
- `shell::shell_run_command`: one-shot subshell exec. On Windows via PowerShell, on Unix via `$SHELL -lc`.
- `shell::run_stdin_command`: runs one program directly with a buffer piped to stdin. Used by the opt-in external linter; same authorization and timeout rules.
- `format::format_text`: opt-in format-on-save. Pipes the buffer to a formatter already on PATH (biome, prettier, rustfmt, gofmt, ruff) and returns stdout; no-ops when the tool is absent.
- `workspace::*`: `workspace_authorize` / `workspace_current_dir` plus the WSL bridge. This registry is the gate for every path the backend touches, including agent-spawned cwd authorization and symlink-escape rejection.
- `harness_history::*`: read-only access to what each harness already recorded. `harness_sessions` lists every past session, `harness_transcript` opens one. Four JSONL layouts (Pi/OMP/CommandCode/Claude) plus Hermes SQLite. Nothing is copied or written.
- `memory::workspace_memory`: reads `AGNI.md`, `AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.github/copilot-instructions.md` for a workspace, 64 KiB per file. Never injected into prompts; agents ask through `agni_read_memory`.
- `bridge::*`: the loopback MCP server that exposes Agni to agents (`docs/agent-bridge.md`). `bridge_start` / `bridge_stop`, `bridge_grant_session` (per-session token bound to a root, permission mode and spawn depth), `bridge_release_session`, `bridge_set_mode`, and `agni_tool_reply` for host round-trips. Tools split into read, artboard and host groups; the artboard tools (`agni_design_*`) resolve only inside `<root>/.agni/design`, so they need no approval in any mode, while `agni_spawn_thread` is mode-gated and refuses a thread that is itself spawned.
- `acp::*`: ACP harness processes (v1 and v2 over stdio). `acp_start` / `acp_start_managed` / `acp_start_custom` spawn, `acp_send` writes, and each session streams `AcpProcessEvent` frames back through a Tauri `Channel`. `SessionTable` is `Arc<Mutex<HashMap<u64, Arc<AcpSession>>>>` capped at `ACP_MAX_SESSIONS = 8`. Also `acp_agents`, `acp_registry_*` re-exports, and `acp_omp_mcp_config`.
- `acp_terminal::*`: agent-owned terminals (`acp_terminal_create` / `output` / `wait_for_exit` / `kill` / `release` / `close_all`), separate from the user's PTY sessions.
- `acp_registry::*`: registry-driven harness install. `acp_registry_install` verifies `sha256` for downloads and supports install specs, with size and timeout caps; `acp_registry_uninstall` and `acp_registry_installed` round it out.
- `pi::*`: `pi_start` spawns `pi --mode rpc` and streams frames; `pi_send` / `pi_stop` / `pi_list_sessions` / `pi_close_all` manage it. `PiState` holds the single global Pi session.
- `profile_lock::*` / `profile_probe::*` / `profile_storage::*`: per-account admission control (`profile_acquire` / `profile_release` / `profile_locks`), the bounded account probe with a fixed command allowlist, and managed profile directory creation.
- `secrets::*`: OS keychain storage (`secret_set` / `secret_get` / `secret_has` / `secret_delete`) via the `keyring` crate, service-scoped. Profile env values and provider API keys reference these by account name. `env_var_present` reports only whether a provider variable is set in the app environment.
- `usage::*`: usage engine over other tools' own data. Read-only: Claude Code and CommandCode JSONL, OpenCode SQLite, Hermes JSONL, bucketed by period and grain.
- `http::http_request`: outbound HTTP from the backend (bypasses browser CORS), streaming `HttpEvent`. This is the only HTTP path; the app listens on nothing.
- `jsonl.rs` / `proc.rs` / `format.rs` helpers and `pets::*` for the pet overlay window.
- `agent::*`: Claude Code hook installer (writes OSC 777 notification hooks into `~/.claude/settings.json`).
- `pick_folder::pick_folder`: native OS folder picker dialog for "Open Folder".
- `open_settings_window`: separate webview window for Settings.

### PTY shell integration

PTY shells are bootstrapped via injected init scripts in `src-tauri/src/modules/pty/scripts/`:

- **Unix** (`zshenv.zsh`, `zprofile.zsh`, `zlogin.zsh`, `zshrc.zsh`, `bashrc.bash`, `init.fish`) — emit OSC 7 (cwd) and OSC 133 A/B/C/D (prompt boundaries + exit code) so the host can track cwd and detect command boundaries.
- **Windows** (`profile.ps1`) — wraps the user's `prompt` function to emit OSC 7 + OSC 133 A/B/D.

### Agent detection

`pty/agent_detect.rs` scans PTY output for OSC 133;C (command start) and OSC 777 markers from Claude Code hooks. Detects these agents by binary name: `claude`, `codex`, `pi`, `opencode`, `agy`, `gemini`, `hermes`. Emits `agni:agent-signal` events consumed by the frontend notification system. Zero cost when no agent runs.

### Frontend (`src/`)

Single-window React app. Path alias `@/*` → `src/*`. Three HTML entries share it: `index.html` (workspace), `settings.html` (separate settings window), `pet.html` (always-on-top pet overlay). Tabs are a tagged union (`kind`: `terminal` | `editor` | `preview` | `http-client` | `markdown` | `html` | `image` | `pdf` | `git-diff` | `git-history` | `git-commit-file` | `agent`) and **not** unmounted on switch — they're hidden via `invisible pointer-events-none`.

Every pane sits under a `ErrorBoundary` (`src/components/ErrorBoundary.tsx`) and uncaught errors funnel through `reportError` (`src/lib/errors.ts`), which logs to console + the native log and raises a throttled toast.

### Module layout

- **terminal/** — `TerminalStack` with xterm.js WebGL renderer. `osc-handlers.ts` parses OSC 7 + OSC 133. The xterm color palette is driven by the central theme engine.
- **editor/** — CodeMirror 6. Supports vim mode, prebuilt themes, an optional two-pane split (`editor.split`, Mod+\\), opt-in format-on-save, and opt-in inline diagnostics from an external linter (`lib/externalDiagnostics.ts`). Both opt-ins are preferences that default off.
- **explorer/** — file tree with Catppuccin icons, fuzzy search, keyboard nav.
- **search/** — workspace content search (`fs_grep`) with a toggleable replace row backed by `fs_replace` (preview then apply).
- **preview/** — auto-detected dev-server preview tab.
- **tabs/** — `useTabs` is source of truth for tab list + active id, plus `secondaryId` for the editor split.
- **header/** — top bar + inline search. `NotificationBell` for agent alerts.
- **statusbar/** — bottom bar, `CwdBreadcrumb`, workspace env selector.
- **shortcuts/** — keymap registry + `useGlobalShortcuts`.
- **settings/** — settings store, preferences hook, settings window.
- **sidebar/** — activity bar + collapsible side panels (threads, explorer, search, source control).
- **source-control/** — git status / stage / commit panel and diff workflow. `useSourceControl` revalidates on window focus, on `fs:file-written` / `fs:changed` events, and by a 3s poll while a git view is on screen, so the change list does not go stale while the app stays focused. A refresh requested during an in-flight read is queued and re-run instead of dropped, and `reusableRoot` compares paths across git's forward slashes and native spellings. `git_status` merges `git diff --numstat -z HEAD` into each changed file (`additions`/`deletions`), shown as `+N -N` on rows and used by the per-turn changed-files card; the status bar shows the current branch and warns when the terminal cwd is outside the tracked repo.
- **git-history/** — commit graph rail, refs, per-commit file diffs.
- **markdown/** — markdown preview renderer with Lezer syntax highlighting.
- **workspace/** — workspace environment switching (Local + WSL distros).
- **theme/** — custom theme engine. `ThemeProvider` + `applyTheme` write CSS variables; built-in presets (`agni-default`, nord, tide, catppuccin, tokyo-night, caffeine, gruvbox, sage, rose-pine), user themes via `customThemes.ts`.
- **updater/** — auto-updater UI.
- **agent-panel/** — the T3-style agent surface. `AgentDock` hosts every open conversation; `ThreadsSidebar` is the left rail list of open threads grouped by workspace with live harness titles; `AgentPicker` (harness + model, with a disposable-session probe) starts sessions. Harness, account and model are chosen inside the panel, not the sidebar. Thread UI state (pins, renames, last-visited timestamps, MRU order, collapsed folders) is persisted to localStorage under `agni:thread-ui:v1` by `lib/threadUiStore.ts`, keyed by the stable tab key rather than the per-launch numeric tab id. Session identity itself (agent, cwd, profile, model) stays in the settings store (`agentSessions`). Sibling threads carry a `variant` (`btw` for `/btw`, `spawn:<n>` for an agent-requested thread) that is part of both the tab key and the ACP session key, so two threads on the same checkout do not collide; `spawnDepth` rides the bridge grant to stop agents nesting spawns. `/btw <question>` opens `BTW: <question>` in the same project with the main thread's visible tail (`agent-ui/lib/btw.ts`, 24 KiB cap, newest kept) and never joins or steers the main run. The composer's "Spin up" picker hands the current prompt to another harness as a fresh thread (`onSpawnAgent`), so one harness can delegate a task to a different one. `AgentHistoryPanel` lists and opens what each harness already recorded, and its Resume action stages `lib/resumeIntent.ts` so the matching thread resumes that exact session. `WorktreeDialog` creates a worktree and opens a sibling thread rooted there, or reports and removes one, refusing while it is dirty. The panel follows the active project (`lib/projectScope.ts`): switching folders activates that project's newest thread or the start surface (a restored thread from another project is never activated, and a worktree thread counts as its checkout's project), while opening a thread switches the project to its folder, so the agent's cwd is always the folder the user is in. Threads can repeat in one folder: New thread stamps a `thread:<n>` variant (already part of the tab key, the ACP session key and the restore record), while the pickers match an existing thread by folder so they never jump to another project. `Open beside` in a thread row tiles it next to the active one (up to four keys, persisted under `agni:agent-tiles:v1`); every tiled pane stays live, the focused pane owns the active project, and a tile bar returns a view to the single-pane layout. The rail sorts by status (waiting, error, working, unread, idle) inside pins, and `Mod+Shift+A` opens the new-thread picker from anywhere.
- **agents/** — terminal agent notifications. `agentStore.ts` tracks sessions, `route.ts` routes notifications (OS-notify when unfocused, toast when focused-but-hidden), `NotificationBell` in header. Terminal detection is Rust-side (`pty/agent_detect.rs`).
- **Post-turn checks** live in `run/lib/turnCheck.ts`: after a clean turn, `package.json`'s test script or `Cargo.toml` selects `npm test --silent` or `cargo check`, run through `shell_run_command` with a 120 s bound. One failure queues one editable repair prompt through `promptQueue`; a manual send resets the budget and a late result is dropped when the thread moved on. Off by default (`postTurnCheck`).
- **Composer drops** use the same native drop event as the terminal: images/audio become attachments, text files up to 64 KiB and folders become context blocks. Nothing is persisted beyond the existing draft/attachment memory.
- **Claude usage** is read by `claude_usage` in Rust: the account's own saved login, the fixed OAuth usage endpoint, and only the 5-hour/weekly windows plus reset times ever cross IPC. `settings/sections/ProfilesSection.tsx` shows them per Claude profile; the current snapshots live in `accountUsage` (24 h cap, 64 accounts) and let pooled selection prefer headroom. API-key logins report unavailable, an expired login asks for Claude Code, and macOS Keychain-backed default logins are not read yet. Codex has no reader because Agni has no built-in Codex agent.
- **Turn usage** is not stored: `AcpPanel` snapshots `state.usage` when a turn starts and writes the context/cost delta into that turn's card footer after it ends. Reloading loses the footer, which is intentional.
- **Agent updates** are read-only: `agent_versions.rs` probes the built-in CLIs with `--version` (fixed allowlist), `agent_updates.rs` compares against fixed public release feeds, and Settings → ACP shows update/current/manual. Nothing installs.
- **Model health** is a bounded current map in preferences: two harness failures in 30 minutes pause an `agent:model` for 10 minutes, doubling per further failure to 2 hours. A success clears it. The picker marks and refuses a paused model; Settings → ACP lists paused entries with Resume.
- **Account limits** live in `agent-panel/lib/accountLimit.ts`: a limit error from an ACP harness becomes a hold with a parsed reset time (duration, local time or ISO; one hour when it says nothing). Only current holds are stored, as `accountHolds` in preferences; they are dropped on load once expired. `accountPool` lets a new thread skip a held profile, and the held thread offers Continue on another account with a bounded handoff prompt. This is error-driven: proactive provider quota meters are not read yet.
- **Provider keys** live in `settings/sections/ProviderKeysSection.tsx`: the per-harness key form stores the value in the OS keychain as `provider:<agent>:<ENV>`, keeps only the `{ env, account }` reference in `providerKeys`, and shows saved / environment / missing status. `agent-panel/lib/providerCredentials.ts` injects the reference into every launch for that harness; a profile environment value with the same name wins. A `globalEnv` list uses the same keychain-reference shape and is merged before provider and profile values. The value never enters settings, logs or the transcript.
- **agent-ui/** — presentation shared by both harness families, deliberately harness-agnostic: `Conversation` (stick-to-bottom + minimap slot), `Messages` (Streamdown with the stable/tail streaming split), `Composer` primitives, `Header`, `ToolRow` / `ToolGroup`, `Thinking`, `TimelineMinimap`, `ChangedFilesCard` (one-line file strip that expands to inline agent patches), `TurnCard` (one card per turn with a verbal summary of what the turn did, the running step, a right-aligned duration, Read more, queued prompts), `QueuedRunsControl`. `lib/` holds the pure parts: `incrementalMarkdown`, `groupToolRuns`, `turns`, `folderContext` (folder tree attachments and `Attached context` folding), `btw` (bounded main-thread context for a side thread), `minimap`, `tokens` (shared @ and / detection), `promptQueue`, `promptHistory`, `secrets` (redaction), `sounds`, `path`.
- **pi-agent/** — the Pi family. One global Pi process (`pi --mode rpc`); `store.ts` is a module-level zustand store with `ensurePiStarted`, `promptPi`, `steerPi`, `abortPi`, `compactPiSession`, `forkPiSession`, `exportPiSession`, `setPiModel`, `setPiThinkingLevel`. `PetCompanion` / `PetOverlayBridge` drive the pet window.
- **acp-agent/** — ACP client (Agent Client Protocol) speaking v1 and v2 over stdio. `session/client.ts` owns the JSON-RPC lifecycle (batch frames, version negotiation, session list/load/resume/fork/delete/set_model/set_mode/set_config_option, client-side fs + terminal + permission + elicitation handlers); `session/registry.ts` keys sessions by agent + profile + cwd + workspace + variant with a 10 minute idle TTL; `session/context.tsx` binds a vanilla zustand store to React. `projector.ts` reduces transport frames, `acpState.ts` is the pure `session/update` reducer, `elicitation.ts` parses the JSON-Schema form surface, `terminalAuth.ts` renders the shell line for `type: "terminal"` auth methods, `lib/runtimeModes.ts` maps Agni's four permission modes onto whatever each agent advertises. Agent-owned terminal display is polled through the Rust `acp_terminal_*` commands.
- **command-palette/** — `Cmd+Shift+P` command palette.
- **html-preview/** — HTML file preview tab, sandboxed.
- **media-preview/** — image and PDF tabs.
- **http-client/** — request/response tab with `lib/curl.ts` parsing pasted curl commands.
- **preview-annotate/** — click an element in the preview, annotate it, hand the note to the composer (`draftStore.ts` + `App.tsx` opens the right panel when a draft is staged).
- **projects/** — open projects are first-class: `lib/registry.ts` holds `{ id, root, workspace, label }` with longest-prefix cwd matching, `actions.ts` authorizes a root in Rust and persists the list, and `ProjectSwitcher.tsx` renders the rail control. The active project root drives the explorer; the dock's cwd is a suggestion for folders outside every project, which the switcher offers to add as one. Closing a project forgets its root when no other project shares it.
- **run/** — the project's declared run contract. `.agni/run.json` (`{ command, previewUrl?, label? }`) is parsed by `lib/runConfig.ts`, re-read when that file is written, and rendered by `RunControl` in the status bar beside the branch. Run types one `cd <root>; <command>` line into a fresh dock pane (`runInDockTerminalLocal`) and opens `previewUrl` in a preview tab. A missing file renders nothing; an invalid one shows the reason instead of a button.
- **design-canvas/** — `.agni/design/*.html` artboards. `DesignDialog` lists and creates them and opens one in the HTML preview tab, where element comments also append to `.agni/design/comments.json` (`lib/comments.ts`) so an agent can read every note through `agni_design_comments`. Artboards are ordinary files: diffs, review and worktrees already cover them.
- **terminal-dock/** — bottom terminal dock, separate from agent-owned terminals. Pane trees are kept per project (`useTerminalDock` parks a project's tree instead of tearing it down), so switching projects leaves running PTYs alone; `dockLocation.ts` publishes the active cwd for the project switcher's "add this folder" suggestion. A workspace-environment switch still resets every tree.

### ACP client notes

- Negotiates `protocolVersion` 1 or 2 per connection and shapes payloads to the negotiated version.
- v2 specifics: `session/prompt` acknowledges insertion (completion arrives as an idle `state_update`), tool calls are upserts with omit/`null`/value patch semantics, `plan_update` nests entries under a `planId`, agent terminals stream base64 `terminal_output_chunk` frames and `terminal_update` snapshots, diffs carry `changes[]` plus an optional git `patch`, permissions use a required `title` plus a `tool_call` or `command` `subject`.
- v1 specifics: `clientCapabilities.session.notices` and `clientCapabilities.session.compaction` must be advertised or agents must not send `notice`, `compaction_update` or `compaction_summary_chunk`.
- Model selection has two shapes: a `model` config option (`session/set_config_option`) or an ACP `SessionModelState` catalog (`session/set_model`). The config option wins when an agent sends both, and `session/set_model` is only sent to agents that advertised a catalog.
- `session/fork` is a draft RFD, gated on the agent advertising `session: { fork: {} }`.
- OMP ACP sessions forward existing user and project `~/.omp/agent/mcp.json` / `<workspace>/.omp/mcp.json` configurations as ACP `mcpServers` on new, load, resume and fork. OMP disables its on-disk MCP discovery in ACP mode. Other agents still receive an empty array for ACP v1 (required), and omit the field for v2. WSL OMP MCP forwarding is not yet supported.
- `_meta` is read but never sent: ACP makes it optional and implementations must not assume its contents, so no extension payload is advertised.
- Unknown enum and union values are preserved rather than dropped (`rawMode`, `{ type: "unknown" }` subjects) so a future ACP variant can still be replayed or proxied.
- Permission options are classified by `lib/permission.ts`: one-time (`allow_once`) versus lasting (`allow_always`, `lasting`, `persist`, `forever`). Only a one-time option is ever approved on the user's behalf; a lasting grant needs an explicit click on that option, because it outlives the turn. Unrecognized kinds are treated as `unknown`, never as safe.
- Elicitation fields marked `format: "password"`, `writeOnly: true` or `x-secret: true` carry `secret: true` and render as password inputs; form values live in component state only, never in a draft.
- Artboards (`agni_design_*`) and folder context (`fs_folder_context`) are the only workspace writes the bridge owns; everything else stays with the harness.

### UI conventions

- **shadcn/ui** configured (`components.json`, base `mist`, icon lib **hugeicons**).
- **Tailwind v4** — config in `src/App.css` via `@theme`.
- Animation: `motion` (Framer Motion successor). Resizable layout: `react-resizable-panels`.
- Path imports: always `@/…`, never relative across modules.
- Cross-platform paths: canonical form is forward-slash.

### Window styling

- macOS: `titleBarStyle: Overlay` + `hiddenTitle: true`.
- Linux/Windows: `decorations: false` + `transparent: true`, custom `WindowControls`.

### Cross-platform conventions

- HOME / cache dirs: use the `dirs` crate.
- Shell init scripts: gate Unix-only logic behind `#[cfg(unix)]`.
- Terminal input: send `\r` (CR) for Enter, not `\n` (LF).

### Bundle config

- `bundle.targets: "all"` with per-platform sections in `tauri.conf.json`.
- Auto-updater configured with a public minisign key at release artifacts URL.
