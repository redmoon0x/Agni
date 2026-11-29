# Agent surface: approvals, drafts, and memory

Three things the agent panel got that change how it behaves under load. All are
read-local, none add a store.

## Approvals queue, not a single slot

`AcpState.permission` and `AcpState.elicitation` used to be one slot each:

- A second `session/request_permission` **overwrote** the first. The first request's
  JSON-RPC id was lost, and the agent was blocked on it forever.
- A second `elicitation/create` was **refused** with `-32000 Another elicitation is
  already awaiting input`. The agent got an error instead of an answer.

Both now queue:

| Field | Holds |
|---|---|
| `permission` | the request on screen |
| `pendingPermissions` | requests that arrived while it was showing |
| `elicitation` | the form on screen |
| `pendingElicitations` | forms behind it |

`respondPermission` and `respondElicitation` answer the visible request and promote the
next one from its queue. `cancel()` drains every queue, because each entry carries an id
the agent is waiting on.

`ApprovalBar` replaces the single permission card: a slim bar above the composer with the
count, `Deny`, and `Approve all` only when every queued request offers the same non-reject
option — so the shortcut can never accept something the user would have refused. The
elicitation prompt shows "N more questions after this".

Tests: 4 new cases in `projector.test.ts` covering queueing, promotion, and completing a
queued-but-not-shown URL elicitation.

## Drafts survive a thread switch

`src/modules/agent-ui/lib/draft.ts`, keyed `agent:profile:root` in localStorage:

- restores the unsent composer text on mount, so switching tabs or reloading does not
  lose it
- debounced 300 ms, flushed on unmount so the last keystrokes survive
- cleared on send and on steer
- capped at 200,000 characters; an empty draft removes the entry rather than storing blanks
- survives localStorage being unavailable or full

`initialPrompt` still wins on first mount, so "Spin up" keeps pre-filling.

Plain text and unencrypted, like any composer storage: a draft can contain something the
user pasted. It is local only, and nothing prunes it silently — `draftStorageUsage()`
exists so storage use can be explained, not enforced.

## Large pastes become files

A paste over **32 KiB** in the composer is written to `.agni/pastes/pasted-<stamp>.txt`
in the workspace and attached as a mention, with a notice in the composer. Below the
threshold nothing changes, and an image paste still goes down the image path.

The reason is context, not ergonomics: 60k characters of log in the textarea is re-sent in
full on every subsequent turn. As a file it is read only when the agent opens it.

## Memory is readable, not injected

`src-tauri/src/modules/memory.rs` reads the conventional files when asked:

```
AGNI.md, AGENTS.md, CLAUDE.md, .cursorrules, .github/copilot-instructions.md
```

64 KiB per file, workspace-authorized, binary files skipped, absent files simply absent.
Exposed two ways:

- `workspace_memory(root)` IPC for the UI
- `agni_read_memory` bridge tool, so an agent can fetch it (available in every permission
  mode, because it is a read)

The Memory tab in the history panel lists what exists with sizes and previews.

**Agni never splices these into a prompt.** Each harness already loads its own memory;
injecting extra text would mean Agni silently adding to what the user sent. This is a
deliberate departure from the plan's "inject once as a cached system prompt" — the agent
asks, Agni answers.

## Verification

- 253 Rust tests (10 new in `memory.rs`, 6 new in the bridge for `agni_read_memory`).
- 427 frontend tests (6 new for drafts, 4 new for the approval queue).
- `cargo clippy` clean, `pnpm check-types` clean, `pnpm build` compiles, lint at the
  pre-existing 79 warnings.
