# Borrow list, round two: PandaCode → Agni

Companion to `docs/t3code-borrow-list.md` and `docs/harness-history.md`. Every "Agni today"
claim below was checked against the code, not taken from `README.md` or `AGNI.md` (both were
stale; `AGNI.md` is corrected as of this round).

Reference: https://github.com/aicodeking/pandacode (read at `d04ca528`).
Shipped from round one: `docs/agent-bridge.md`, `docs/agent-surface.md`,
`docs/harness-history.md`, turn cards, approvals queue, drafts, memory read.

This round is ordered. Item 1 is the next thing to build; the rest follow in the order
given unless something changes.

---

## 1. Multiple projects open at once

**What PandaCode does.** Projects are first-class: you open as many as you like, each task
belongs to a project, and the sidebar/board filter by project. A task keeps its project for
its whole life, and switching between them does not restart anything.

**Agni today.** Exactly one workspace at a time, and it is *derived* rather than chosen.
`useWorkspaceCwd` (`src/modules/tabs/lib/useWorkspaceCwd.ts`) computes
`explorerRoot = dockActiveCwd ?? lastDockCwd ?? home`, so the workspace root is whichever
folder the **focused terminal pane** is in. Editor, preview and git tabs deliberately never
drive it. `lastProjectRoot` remembers one folder across restarts. Switching local↔WSL tears
down every session (`useWorkspaceSwitcher`).

That derivation is the seed of the feature and also its problem. It means Agni can already
*sort of* work across folders — cd a terminal elsewhere and the explorer follows — but there
is no model behind it: no project list, no per-project state, and every global surface (git
panel, source control, search, settings) keys off that one string. Close the terminal and
the context is gone; open two projects and only one wins.

The interesting part: **Rust is already multi-root.** `WorkspaceRegistry` holds a
`HashSet<PathBuf>` of authorized roots and `is_authorized` accepts anything under any of
them. Only the frontend assumes a single workspace.

**What to build.**

1. `ProjectRegistry` in the frontend: `{ id, root, workspace, label }`, persisted list plus
   the active one. Replaces the single `lastProjectRoot` (keep it as a migration source).
2. `explorerRoot` becomes "active project root", not "dock cwd". Keep the dock's cwd as a
   *suggestion* when it lands inside an already-open project, and offer "add this folder as
   a project" when it does not — that preserves today's convenience without the surprise.
3. Threads already group by cwd (`groupThreads` in `agent-panel/lib/threads.ts`), so the
   sidebar gains a project level above that rather than inventing one.
4. Rust: `workspace_authorize` is already additive, so opening a project is one call. Add
   `workspace_forget` so closing a project does not leave a root authorized forever.
5. Per-project terminal dock roots. Today the dock resets on workspace switch; with several
   projects open it should hold one dock tree per project.

**Risks.** Every path-scoped feature currently assumes one root: git panel, source control,
search, the agent bridge grant. The bridge is fine (its root is per session), but the
source-control hooks key on a single `repoRoot`. Those need a `projectId` or a root argument
before this is safe.

**Cost.** Frontend-most, with one new Rust command. Highest value of anything on this list
because every other feature below gets better once a thread can live in a different project.

---

## 2. Per-thread worktrees

**What PandaCode does.** A task works either in the main checkout (**Local**) or its own
**Worktree**. Worktrees live at `<project>-worktrees/<branch>`; a not-yet-started task moves
into one in place, a started task spawns a sibling. Removal never uses `--force`, refuses a
dirty checkout (naming the uncommitted count), and deletes the branch only when merged. A
missing folder reads **Worktree missing** with Recreate / Settle.

**Agni today.** Nothing. `git worktree` does not appear in `src-tauri/src/modules/git/`; the
`worktreeStatus` hits in `useSourceControlPanel.ts` are porcelain status codes, not
worktrees.

**Why this composes well.** Sessions are keyed `agent + profile + cwd + workspace`
(`acpSessionKey`), so a worktree thread is just a session with a different cwd. The bridge
grant now carries a per-session root, so its tools follow the worktree automatically.

**What to build.**

- Rust, on the existing `run_git`: `worktree_create`, `worktree_status`, `worktree_remove`,
  `worktree_prune`. `worktree_status` reports exists / dirty / ahead / merged-into-main.
- Guard rules copied verbatim from PandaCode: no `--force`, never remove dirty, branch
  deleted only when merged, validate the branch name.
- Frontend: a chip on the thread showing Local vs Worktree + branch, with one dialog.
- Decide up front: worktree as a *new thread* only (simple, safe) or also adoptable
  mid-conversation. Doing only the first is a day's work and covers the real case.

**Cost.** Medium. Four Rust commands and one dialog.

---

## 3. ACP features we receive but do not use

This is the section you asked for specifically. Agni is a competent ACP client, but several
things the protocol gives us are thrown away or only half-wired, and PandaCode uses them.

| Signal | Agni today | What PandaCode does | What we should do |
|---|---|---|---|
| `session/set_mode` | Awaits the response, then sets `currentMode` — **already correct**. `setModel` even rolls back optimistically on failure. | Same, and fails the turn if the mode is not advertised. | Nothing needed. Verified: `client.ts:1290`. |
| Permission `kind` | Kept as an opaque string; used only to style the button (`startsWith("reject")`). | Distinguishes one-time (`allow_once`) from lasting (`allow_always`, `lastingOnly`). Auto-granting logic refuses lasting grants because they outlive the turn. | Track `allow_once` vs `allow_always` in the model. "Approve all" already picks only a non-reject option, but it does not check whether that option is *lasting*, so it can grant more than one click asked for. |
| `available_commands` | Parsed into `state.commands` and offered as `/` suggestions, but only when the *whole* input is `/cmd` (`/^\/(\S*)$/` on the first line). | Slash commands are a first-class surface, including skills and per-command help. | Allow `/cmd` mid-prompt and after a mention rather than only as the entire input. |
| `terminal/*` | Full implementation in our client (`terminal/create`, `output`, `wait_for_exit`, `kill`, `release`) plus Rust `acp_terminal_*`. | Same, and also surfaces the command with its exit code in the transcript. | Already good; expose exit code and a "copy output" affordance on the terminal row. |
| `additionalDirectories` | Advertised and sent at `session/new` only. | Same, but also editable mid-session and reflected in the panel. | Make the extra-folders dialog able to change an existing session, or say plainly that it needs a restart. |
| `_meta` | Read, never sent (deliberate). | Uses `_meta` for provider-specific extras. | Keep as-is. Sending unknown `_meta` is the riskier direction. |
| Session resume | Newest harness session only (`resumeLatest`). | Named per-task session with an explicit "resume this one". | Now possible: the history reader in `docs/harness-history.md` can open any past session, so per-session resume is mostly wiring. |

**The one that matters most** is the permission `kind`. Everywhere else a dropped detail
degrades gracefully; here the user can believe they granted one action and have granted a
standing one.

---

## 4. Chat UI/UX worth copying

You asked about PandaCode's chat surface. Concrete items, skipping the parts that are purely
theirs (procedural scenes, wallpapers, glass).

**Already done, do not redo:** one card per turn with elapsed time and collapsed tool runs
(`agent-ui/TurnCard.tsx`), attributed changed files, approvals above the composer, find in
thread, context chip.

### 4a. The turn card

1. **Read more.** PandaCode truncates a long final answer to a few lines with a **Read more**
   expander inside the turn card. Agni renders everything, so a 300-line answer pushes the
   next prompt off-screen. Small, high-frequency win.
2. **Running step in the header.** We show `Worked · 12 steps · 2m 14s`. While working,
   theirs names the current action (`Editing src/App.tsx`), which tells you *what* is
   happening rather than *how much*. We already have the tool rows; this is a derive-and-show.
3. **Queued message inside the card.** When you send while an agent works, theirs shows the
   queued message inline as part of the turn. Our queue is persisted and editable but lives
   above the composer, detached from the conversation.
4. **Copy / fork / edit as one hover row** on any message. We have copy and fork on assistant
   messages; edit-and-resend is still missing (§6.1).
5. **Turn footer actions.** `Open diff` beside the changed-files summary, so the review loop
   ends inside the conversation instead of jumping tabs (§6.2).

### 4b. The composer

6. **One `+` menu for every attachment kind**, instead of separate buttons: files, a folder,
   project files, and a sketch. Ours has an image/audio attach button and `@` mentions.
7. **Drag-and-drop anywhere on the window**, with the composer lighting up as a drop target.
   We accept paste and picker only.
8. **Folder attachments as context**, not just files: absolute path plus a shallow sorted tree
   (3 levels, 240 lines, hidden/build folders skipped), so the model can orient itself. This
   is cheap and removes a real friction — today you attach files one by one or type a path.
9. **Document extraction to text.** PDF/DOCX/RTF become a bounded text block (32 KiB each,
   up to 5 per message) in the same shape as file context, with the chip saying when it was
   cut. Heavier: needs extraction per platform. Worth it for PDF review, skippable otherwise.
10. **Image normalization.** Scale to 2048 px long edge and re-encode as PNG so every harness
    gets a block it understands; refuse HEIC/GIF/SVG with a note rather than sending bytes
    nothing can read. Our limits are 4 attachments / 6 MiB, which is close, but we pass the
    original bytes through.
11. **Attached-context folding.** Everything appended at send time (file, document, folder,
    image notes) collapses behind one **Attached context** summary under the user message, so
    the transcript reads as what *you said*. We already fold `extras` into user messages;
    this generalizes it.

### 4c. Structured questions and approvals

12. **Stacked questions** — done this round (approval queue, pending elicitations).
13. **Secret inputs use password fields and never enter history.** Worth checking our
    elicitation form: if a question is marked secret we should mask it, and it must not land
    in a stored draft.

### 4d. The design canvas (a genuinely new surface)

14. **Agents design UI as HTML artboards, reviewed beside the chat.** Files live in the
    checkout (`.pandacode/design/<name>.html`), render in a script-disabled sandboxed iframe,
    and the user clicks elements to leave comments that are collected and sent to the agent as
    one prompt.

    The design worth noting is not the canvas, it is the **contract**: artboards are ordinary
    files, so diffs, review and worktree merges already cover them; comments are a small JSON
    file with a CSS selector and a bounding box; the agent gets five tools that only touch
    that one folder, needing no approval. No new storage, no new review path.

    Agni is closer to this than it looks: we have `html-preview`, `preview-annotate` (click an
    element and send the note to the composer), and a CodeMirror editor. The missing pieces
    are the `.agni/design/` convention and letting an agent write artboards through the
    bridge. That is a natural next step after the bridge work, and it is the most interesting
    UI idea in the repository — it turns "make me a dashboard" into a review loop.

    Cost: medium. Scope it as *only* artboards + element comments; skip moodboards, design
    tokens and in-canvas editing, which are listed as not-in-this-version upstream either.

**Deliberately not copying:** the frozen/settled thread states, tiling up to six threads (we
have an editor split and a dock; tiling is a different window model), the sketch/mockup
editor (a drawing app is its own project), and the scenes.

---

## 5. How agents spawn: teams, workers, routing

This is PandaCode's biggest surface area and the easiest thing to copy badly. Reading
`docs/architect-workers.md` in full, the parts that are *architecture* rather than product:

**Their model.** An architect agent receives the task and decomposes it. It dispatches named
worker assignments, each with an explicit file scope, a model profile, a `readOnly` flag and
optional dependencies. Workers are separate harness sessions. The architect reviews results
and can follow up. Teams are persisted; snapshots stream to the UI by revision.

**The hard-won details** (the ones we would get wrong):

- **Workers always run full access.** The lead's permission mode applies to the lead only.
  A worker waiting for approval would stall the team, so PandaCode grants worker approvals at
  the backend and refuses *lasting* grants, because they outlive the worker's task. It also
  refuses "always-ask" tools and answers worker questions with the recommended option.
- **File scopes are advisory, not a sandbox.** Overlapping *writing* scopes are serialized so
  two workers do not edit the same file; readers run alongside writers.
- **Silence watchdog.** A team turn with no output for 20 minutes is stopped; a worker that
  settles without a reply is asked once, then fails.
- **No background polling.** Completion events wake the architect; the harness process ends
  each turn.
- **Bounded handoff on harness switch** (200 messages / 64 KiB).
- **Tool catalog delivered over a per-run loopback MCP endpoint** — which is exactly the
  mechanism we just built for `agni_*` tools. Their teams ride the same rail.

**What Agni should take, in order:**

1. **Nothing yet.** Agni has one session per thread and no task/project model; teams need §1
   first. Building teams on a single-workspace app means every worker fights over one root.
2. Then: the *worker approval policy* (full access for workers, never grant lasting), because
   it is the rule that makes parallel agents safe.
3. Then: file scopes with serialized writers. This is where worktrees (§2) earn their keep —
   a real sandbox instead of an advisory one.
4. Only then: the architect/worker protocol itself.

**What not to copy:** the 21-harness matrix per seat, model routing (local ONNX router plus a
keyword heuristic), Council (adversarial review rounds), sub-workers, bots leading teams.
Each is a large subsystem whose value depends on teams already existing and working.

---

## 6. Remaining smaller borrows

Ordered by value per hour of work.

1. **Edit-and-resend.** PandaCode forks the thread to just before a sent message and puts
   its text back in the composer. Agni has `forkSession` (capability-gated) and the draft
   store; this is the missing UI.
2. **Embedded in-chat diff.** Our turn card opens a `git-diff` tab. PandaCode renders the
   saved patch inline with `@pierre/diffs`. We have CodeMirror merge view already mounted
   read-only elsewhere.
3. **Run script + preview.** A declared script in the checkout (`pandacode-run.sh`
   equivalent) that the Run button executes in a managed terminal, with an optional preview
   URL. Agni has the terminal dock and preview auto-detection; it lacks the declared contract.
4. **Post-turn check.** After a clean turn, optionally run the project's check command and
   queue one editable fix message on failure. Uses the queue and `shell_run_command` we
   already have.
5. **Per-session resume from history.** Open any past session from the history panel, then
   resume *that* session through its harness, not just the newest.
6. **Turn cost/tokens in the card footer.** We show context percent in the composer; the card
   footer could show what that turn cost. Cheap once §6.4 exists.

---

## 7. Do not borrow

| Thing | Why not |
|---|---|
| Agni-owned transcript SQLite | Rejected in round one with measurements (~894 MB already on disk). Read the harness stores instead. |
| Local ONNX model router + keyword routing | Large, and only meaningful once teams exist. |
| Council (multi-round adversarial review) | A whole product inside the product; needs teams. |
| Bots (Telegram/Slack/Discord), Connect relay, mobile app, cloud sandboxes | Different product. |
| Token saver (response-style prompt packs) | It is prompt injection, which contradicts the memory rule we just adopted (ask, don't silently add to prompts). |
| Procedural scenes, wallpapers, macOS glass | Pure identity; Agni's theme engine is already its own. |
| Event-sourced `orchestration-v2` server/client split | Architecture for their shape, not ours. Tauri is already the server. |
| Six-thread tiling | We have editor split + dock; tiling changes the whole window model. |

---

## 8. Sequence

| Step | Item | Why here |
|---|---|---|
| 1 | §1 Multiple projects | Unblocks everything else; Rust half already exists |
| 2 | §2 Worktrees | Composes with §1; makes parallel agents safe |
| 3 | §3 Permission `kind` (one-time vs lasting) | Correctness, not features — a standing grant the user did not ask for is a safety bug |
| 4 | §4a Read more + running step + queued-in-card | Three small, high-frequency chat fixes |
| 5 | §4b.8 Folder attachments, §4b.11 context folding | Cheap, removes real friction |
| 6 | §6.1 Edit-and-resend, §6.2 embedded diff | Closes the turn-card loop |
| 7 | §4d Design canvas (artboards + element comments) | The most interesting UI idea upstream; needs the bridge, which exists |
| 8 | §4b.9 Document extraction, §4b.10 image normalization | Heavier, platform-specific; do when a user asks |
| 9 | §5 Worker approval policy (only if teams are attempted) | Requires §1 and §2 to be meaningful |

Verify each step the way the existing work was verified: pure logic behind unit tests, plus
one ignored test that exercises the real machine where the feature touches disk or git.

---

## Status after this round

The "Agni today" columns above describe the state before this round. What changed:

| Item | State |
|---|---|
| §1 Multiple projects | Done. `src/modules/projects/` holds the registry, actions and switcher; `activeProjectId` drives the explorer root; `workspace_forget` drops a root when the last project using it closes; Open Folder adds a project instead of clearing tabs. The dock keeps one pane tree per project (`useTerminalDock(initialCwd, scope)`). The dock's folder is a suggestion in both directions: parked outside every project it is offered as a new one, and inside another open project the switcher offers a switch to that project. Known limit: the source-control panel still tracks one root (the active project). |
| §2 Per-thread worktrees | Done. `git/worktree.rs` has the four commands with PandaCode's guards; the thread row shows a `Local` or `WT · <branch>` chip and opens `WorktreeDialog`, which creates a worktree and a sibling thread there, reports the dirty count and blocks removal, and offers the merged-only branch delete as a checkbox that appears only once `worktree_status` reports merged. |
| §3 Permission `kind` | Done. `acp-agent/lib/permission.ts` classifies once/lasting/unknown; "Approve all" only fires a one-time option. |
| §3 `available_commands` | Done. `/cmd` is detected anywhere a command word starts, including mid-prompt and after a mention. |
| §3 `terminal/*` | Exit code and signal were already shown; the terminal row now copies its output. |
| §3 `additionalDirectories` mid-session | Not done. Still new-session only. |
| §3 Per-session resume | Done. History opens any recorded session; Resume stages `resumeIntent` and the matching thread resumes that exact id. |
| §4a.1 Read more | Done (before this round). |
| §4a.2 Running step | Done. `turnRunningStep` feeds the turn card header. |
| §4a.3 Queued message in the card | Done. The queue is owned by the panel, so the trailing turn shows what is waiting behind it. |
| §4a.4 Copy / fork / edit | Copy and edit on user messages, fork on assistant messages. Edit appears only on the trailing prompt: ACP has no truncate, so re-editing an answered turn would append rather than replace. |
| §4a.5 Open diff | Done both ways: the changed-files footer opens a diff tab, and each file's patch renders inline from the agent's own data. |
| §4b.6 One `+` menu | Done. Files/images and folder context sit behind one menu. |
| §4b.7 Drag and drop anywhere | Not done. |
| §4b.8 Folder attachments | Done. `fs_folder_context` walks 3 levels and 240 entries, skipping hidden and build folders; the block is appended to the prompt. |
| §4b.9 Document extraction | Not done (step 8 upstream: do when a user asks). |
| §4b.10 Image normalization | Not done (same). |
| §4b.11 Context folding | Done. Appended folder blocks fold behind one "Attached context" summary on the user message. |
| §4c.13 Secret elicitation inputs | Done. Fields carrying `format: "password"`, `writeOnly: true` or `x-secret: true` are marked `secret` and render as password inputs; the form keeps values in component state only, so nothing is drafted. |
| §4d Design canvas | Done at the scoped size: `.agni/design/*.html` artboards, `DesignDialog` to list/create/open them, five `agni_design_*` bridge tools that cannot leave that folder, and element comments appended to `comments.json` on every annotation. No in-canvas editing, tokens or moodboards, matching the scope above. |
| §6.1 Edit-and-resend | Done for the trailing prompt, with the ACP caveat above. |
| §6.2 Embedded diff | Done. The changed-files footer opens a `git-diff` tab, and each file's patch renders inline in the card as a plain patch block; the CodeMirror merge view stays in the diff tab. |
| §6.3 Run script | Not done. |
| §6.4 Post-turn check | Not done. |
| §6.5 Per-session resume | Done (same as §3). |
| §6.6 Turn cost in the footer | Not done. |
| §5 Teams | Not attempted, as ordered: it needs §1 plus §2 to be meaningful, and both now exist but teams are still a separate project. |

Verification this round: `pnpm check-types`, `pnpm test` (453 tests), `pnpm build`,
`cargo clippy --all-targets`, `cargo test --locked` (212 unit + 23 + 26 integration
tests, 1 ignored), plus a real-git worktree test run with `--include-ignored`.

---

## Current backlog: ACP round (replaces the third-pass list)

The previous third-pass list is superseded by this one. What it shipped is
recorded first, then the ACP backlog in build order, then what this pass found in
the rest of the repository.

### Shipped from the third pass

- **Run contract.** `.agni/run.json` (`command`, `previewUrl`, `label`) parsed by
  `src/modules/run/lib/runConfig.ts`, re-read on write, surfaced as a status-bar
  control, executed as one `cd <root>; <command>` line in a dock pane.
- **`/btw` side threads.** `BTW: <question>` in the same project, seeded with the
  main thread's visible tail (24 KiB, newest kept), never joining or steering the
  run. `variant` is part of the tab key and the ACP session key.
- **Agent-requested spawn.** `agni_spawn_thread`, mode-gated, depth-guarded through
  the bridge grant, 8-thread cap, ACP harnesses only.
- **Rail ordering and `Mod+Shift+A`.** Status sorts inside pins; the picker opens
  from anywhere.

### ACP backlog, in order (all shipped)

**1. Permission policy integrity — shipped.**
Agni can quietly loosen a policy. `resolveCompatibleRuntimeMode` in
`src/modules/acp-agent/lib/runtimeModes.ts` falls back downward (`supervised ->
accept-edits -> auto -> full-access`), so a harness advertising only `auto` runs
Supervised as Auto. Rules to adopt from `docs/approvals.md`:

1. Fall back only to an equal or stricter mode. When nothing compatible exists,
   refuse the change and say why; do not run under a different policy.
2. Re-apply the selected policy after `session/load` and `session/resume`, and
   serialize the first prompt behind an in-flight `session/set_mode`. Today
   `setMode` is called only from the mode menu (`AcpPanel.tsx:1551`).
3. In Full access, auto-answer an arriving permission request with the offered
   one-time allow (`permission.ts` already classifies once vs lasting). If only a
   lasting option exists, do not grant it: surface the request and say why. A
   Full-access turn must not sit blocked on a prompt the user opted out of.

**2. Plan mode — shipped.**
Add a fifth policy, `plan`. Map it to the agent's native `plan`/`read-only` mode
when advertised; otherwise reject destructive permission kinds client-side, which
Agni can do because it sees every `session/request_permission` before the UI. ACP
has no universal plan mode, so the client-side fallback is the point. Upstream's
plan-mode table is the spec for what may still read.

**3. Command catalog polish — shipped.**
`available_commands` and `available_commands_update` are parsed
(`acpState.ts:200`), but:

- `AcpCommand.inputHint` is parsed and never rendered. Show it in the suggestion row.
- Slash commands carry attachments today. Kimi's ACP dispatcher drops image blocks,
  so the user believes they attached something. Add a per-agent flavor flag
  (`rejectsAttachmentsOnCommands`) and refuse before sending.
- A failed start leaves `commands` empty. Keep the last successful catalog per
  agent and show a warning rather than an empty menu.
- Tag commands with `source: "agent" | "agni"` (`/btw` is already synthesized), so
  app controls and harness commands are distinguishable.

**4. Approval lifetime — shipped.**
`cancel()` already answers every queued permission and elicitation
(`session/client.ts:1435`). Add run identity: stamp permission and elicitation
entries with the generation and prompt id that raised them, and treat an answer
for a dead run as a no-op. Otherwise a late click can act on a stale request. This
is `acpState` plus `respondPermission`/`respondElicitation` in the client.

**5. Capability inventory — shipped.**
One read-only settings view: each installed harness's last known slash commands,
MCP servers it will receive (OMP forwarding already exists), and discovered skill
directory names. No activation, no secrets, no absolute config paths. Built after
the items above.

**6. Restart honesty — shipped.**
Persist "a turn was in flight" per thread and show an interrupted badge after
restore instead of coming back silently idle. One stored field plus the restore
path in `App.tsx`.

### New finds in this pass

1. **`agni_set_title` — shipped.** Upstream lets the working agent name its own
   conversation through a metadata tool. Agni already trusts harness live titles,
   but a small, mode-free host tool that sets the thread title (bounded, user
   rename wins) would give every harness the same result. Cheap.

2. **Run contract follow-ups — shipped** (from `run-project.md`):
   - Probe the declared preview URL briefly before switching to it, instead of
     opening a connection-refused page.
   - Reuse a live run pane on a second click; replace an exited one.
   - Surface Run beside the changed-files card, not only in the status bar.
   - Optional agent tools `agni_run_project` / `agni_preview_file`, mode-gated,
     so the agent can launch what it built. Keep discovery read-only: parse
     `.agni/run.json`, never execute it to inspect it.

3. **Worktree lifecycle — shipped** (from `worktrees.md`). Our Rust already
   reports `ahead`/`behind`/`merged` and the dialog ignored them. Now: those
   numbers are shown, an existing branch can be attached instead of insisting on
   `-b`, a missing worktree is recreated from its stored branch, the branch slug
   is suggested from the thread title, and `/worktree` is a composer command. No
   new git primitives were needed except attach.

4. **Recipes — open** (from `recipes.md`). `.agni/recipes/<name>.json` with steps
   of kind `prompt`, `slash`, `check`, `approval`, plus a dry run that checks each
   step against the session's command catalog (`slash:<name>`) and disables Run
   while a step is blocked. Execution is one queued message per step, which is
   exactly what `promptQueue` already does. Pure frontend: file read, parse,
   plan, enqueue.

5. **Model health — open.** Record per-model failures and pause a model for a
   while after repeated harness errors. The router itself stays deferred, but the
   pause data is useful on its own next to the existing profile locks.

6. **Local listener discovery — open.** The preview menu is a curated port list
   today (`PreviewAddressBar.tsx`). Upstream discovers actual TCP listeners with
   process names and offers them. A bounded Rust command (`lsof -nP -iTCP
   -sTCP:LISTEN` on macOS/Linux, `netstat -ano` plus a PID name lookup on
   Windows) would feed both the preview menu and the Run contract: probe the
   real port instead of guessing `localhost:5173`.

7. **Agent CLI update check — open.** The registry can install and uninstall
   harnesses but never says one is stale. A read-only "update available" probe
   per installed agent (version on PATH versus the registry entry) is a settings
   line, no auto-update.

### Noted, not scoped

- **Projectless chats.** Upstream gives a chat its own folder and hides project
  surfaces. Agni's thread model has `cwd: null`, so the missing piece is a spawn path
  that does not require a project root, not a new concept. Add only after confirming
  the ACP spawn accepts an empty cwd on every platform.
- **Jujutsu checkouts.** A `.jj` workspace would leave the git panel misleading. A
  read-only detection banner is cheap; a real Changes panel is not. Defer.
- **Browser tab with element context and screenshots.** Upstream runs a child webview
  and must work around Tauri resolving `WebviewWindow` differently while it is open.
  Agni's preview is an iframe, so this is a new primitive, not a borrow. The useful
  slice is listener discovery above.

### Judged and deferred again

- **Panda Router** (ONNX profiler, cards, success head, escalation). Its only
  consumer is a worker pool Agni does not have.
- **Visual progress PiP** (annotated screenshots per iteration). It needs an agent
  screenshot tool, media storage and a large motion-heavy surface. Interesting only
  once visual iteration is a target.
- **Board with durable stages.** Agni is thread-centric; a board is a new product
  surface, not a borrow.
- **Goals.** Codex-native (`thread/goal/*`); ACP has no equivalent. A token-budget
  warning is already most of what the context chip shows.
- **Teams, council, SQLite turn snapshots, `pandacode_track_files`.** Unchanged
  reasoning: worker pool, storage and tool surface without the substrate they need.

