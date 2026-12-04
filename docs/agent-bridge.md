# App-as-tools bridge: Phase 0 seam report

Status: spike complete 2026-11-28. Product code not yet written.

Question the spike had to answer before any Rust landed: **does a harness accept a
client-declared HTTP MCP server, and does it actually call it?** Agni currently
forces `mcpServers: []` on ACP v1 (`src/modules/acp-agent/session/client.ts:247`),
so nothing in the codebase proved the seam worked.

## Method

`mcp-spike.cjs` (throwaway): one loopback HTTP MCP server on `127.0.0.1:0` with a
random bearer token, recording every request. For each installed harness: spawn it,
`initialize` with Agni's real client capabilities, then `session/new` declaring
`[{ type: "http", name: "agni", url, headers: [Authorization] }]`, and wait 6s for
the harness to connect. A tool list containing `agni_get_context` was offered.

## Results

All four installed harnesses connected, authenticated, and listed tools.

| Harness | Launch | session/new | MCP calls observed | Advertises `mcpCapabilities.http` |
|---|---|---|---|---|
| commandcode | `commandcode acp` | ok | `initialize`, `notifications/initialized`, `tools/list` | true |
| claude | `npx -y @agentclientprotocol/claude-agent-acp` | ok | same | true |
| hermes | `hermes acp` | ok | same | **not advertised** |
| omp | `omp acp` | ok | same | true |

Not installed on this machine, unverified: `opencode`, `kilo`. Their code path is
the same `mcpServers` field and both are ACP-native, so they are expected to work,
but this report does not claim it.

Facts that change the implementation:

1. **Capability advertisement is not a gate.** Hermes never advertises
   `mcpCapabilities` yet connects and lists tools. Do not pre-filter on the
   advertised capability; send the server and let the harness decide.
2. **`Authorization: Bearer` inside `headers[]` works** on every harness, and no
   harness produced an unauthenticated request (`unauthorized: 0` across all four).
   Loopback + bearer token is sufficient; no HMAC or signed requests needed.
3. **All four answer `protocolVersion: 1`** even when asked for 2. Because v1
   requires the `mcpServers` field explicitly, the bridge must be injected on the
   v1 path that Agni currently fills with `[]`.
4. **CommandCode labels the declared server `(editor)`** in its own log, so it
   already treats a client-declared MCP server as the editor integration point.
5. **Claude's adapter advertises `sessionCapabilities.fork`**; CommandCode does not.
   Anything the bridge does that assumes fork must stay capability-gated, as it is
   today.

## Consequence for sprint 1

No design change needed: loopback HTTP MCP with a per-launch bearer token, injected
through the single existing `withMcpServers` choke point, is confirmed on the real
CLIs. The remaining work is the server itself (`src-tauri/src/modules/bridge.rs`),
the host round-trip for UI-acting tools, and the preference gate.

Re-run this spike after a harness upgrade; it is the cheapest way to catch a harness
dropping support for declared servers.

## Implemented surface

- `src-tauri/src/modules/bridge.rs` — the server. `bridge_start` binds loopback:0,
  `bridge_stop` retires it, `bridge_grant_session` mints a per-session token bound to
  a workspace root and permission mode, `bridge_release_session` revokes it,
  `bridge_set_mode` updates a live grant, `agni_tool_reply` completes a host call.
- `src/modules/bridge/client.ts` — `agentBridgeServer()` builds the `mcpServers`
  entry and remembers the token per session key; `syncAgentBridgeMode()` pushes mode
  changes; `watchAgentBridge()` retires the listener and every grant when the
  preference is turned off.
- `src/modules/bridge/useAgentToolBridge.ts` — serves the UI tools, mounted once in
  `App.tsx`.
- `src/modules/bridge/AgentQuestionDialog.tsx` — renders `agni_ask_user`.
- Preference `agentBridgeTools` (Settings, Agents, "Agent app tools"), off by default.

Tools live today: `agni_get_context`, `agni_read_file`, `agni_search_workspace`,
`agni_open_file`, `agni_show_diff`, `agni_ask_user`, `agni_notify`,
`agni_read_memory`, `agni_spawn_thread`, and the five artboard tools:

- `agni_design_list`, `agni_design_read`, `agni_design_write`, `agni_design_delete`,
  `agni_design_comments`.

The artboard tools resolve only inside `<root>/.agni/design` (`design_file_name`
rejects separators, `..`, dot names and non-HTML extensions), so they run in-process
and are offered in every permission mode. That is the point of the design canvas:
ordinary HTML files the agent can write without an approval round-trip, reviewed in
the HTML preview tab where element comments also land in `comments.json`.

`agni_spawn_thread` is a host tool: it opens a new agent thread with a prompt and
returns its id. It needs Auto or Full access, like the other view-changing tools. Its
guard is depth, not approval: each grant carries a spawn depth, the host event exposes
it, and a thread at depth 1 (itself spawned) is refused, so agents cannot nest
threads. The webview additionally enforces the 8-thread cap and only accepts ACP
harnesses. A spawned thread works in the same project root; the agent that opened it
cannot read its replies.

### Gaps closed

The three gaps this file used to list are implemented, so the section is now a record
of what changed rather than an open TODO.

1. **Selection.** `agni_get_context` returns the active editor's selected text as
   `{ selection: { path, text, chars } | null }`. `EditorPaneHandle.getSelection()`
   already existed; the handler just was not asking for it.
2. **Mode gating.** Grants carry a permission mode, and `mode_allows` refuses
   `agni_open_file`, `agni_show_diff` and `agni_notify` to `supervised` and
   `accept-edits` sessions with an MCP error that names the mode. Read tools and
   `agni_ask_user` stay available, because asking is cooperation rather than action.
   Unknown modes fail closed to the supervised rule. A mid-session mode switch is
   pushed into the live grant by `bridge_set_mode`, since a harness keeps the header
   it was given.
3. **Per-session roots.** Tokens are minted per session and map to their own root, so
   two threads on different projects cannot read each other's workspace. Grants expire
   after 12 hours without a request and are revoked when the panel unmounts or the
   preference is switched off.

### Still open

- `agni_get_context` reports the selected text, but not the cursor line/column when
  there is no selection. Cheap to add if an agent asks for it.
- The in-chat diff now renders the agent's own patch inside the turn card; the diff
  tab remains for reviewing files the agent did not send a patch for.
- No general file-write or command tools, on purpose. Agents get those from their own
  harness; the bridge must not become a bypass. The artboard tools are the one narrow
  exception and cannot leave their folder.

### Verification run

- 18 Rust unit tests in `bridge.rs`: allowlist partitioning, unknown tool refusal,
  read tools failing closed with no root, absolute and escaping paths, binary and
  oversize reads, glob-scoped search, hit cap, descriptor coverage, both status
  vocabularies, mode gating per mode, refusal before the host is reached, grant
  isolation between tokens, revocation of one grant without the other, unknown tokens,
  live mode updates in both directions, and token shape.
- 9 HTTP surface checks (unauthorized 401, browser `Origin` 401, initialize,
  tools/list, unknown tool as an `isError` result rather than a crash, read success,
  path escape refused, unknown method -32601, oversize body 413).
- `cargo clippy` clean for the module; `cargo test --locked` 185 + 23 + 26 pass.
- `pnpm check-types`, `pnpm lint` (no new warnings), `pnpm test` 405 pass, and
  `pnpm build` compiles with the eager-graph invariant intact.
