# Harness history: read, never copy

Agni keeps no transcript of its own. Every harness already writes one, so this
reads it where it lies. One copy on disk, and it cannot drift from what the agent
actually recorded.

This was a deliberate reversal. The earlier plan (`agni-ai-first-roadmap.md`, P5) proposed
an Agni-owned SQLite transcript store. Measured on this machine, the harnesses already
hold **~894 MB** of sessions, so a second copy would have doubled the storage and
immediately gone stale. The store idea is dead; this replaces it.

## Where the data lives

| Harness | Store | Format |
|---|---|---|
| Pi | `~/.pi/agent/sessions/<encoded cwd>/<ts>_<id>.jsonl` | event-sourced JSONL |
| OMP | `~/.omp/agent/sessions/**/*.jsonl` | same as Pi (it is a Pi fork) |
| CommandCode | `~/.commandcode/projects/<slug>/<id>.jsonl` | event-sourced JSONL |
| Claude Code | `~/.claude/projects/<slug>/<id>.jsonl` | one record per message |
| Hermes | `%LOCALAPPDATA%/hermes/state.db` | SQLite, `sessions` + `messages` |

`.checkpoints.jsonl` files are skipped: they are edit checkpoints, not conversations.

## What the reader does

`src-tauri/src/modules/harness_history.rs`:

- `harness_sessions()` lists every recorded session, newest first. Listing reads only the
  first 8 KB of each file (cwd, start time, first user text) plus a bounded line count,
  so 1,400+ sessions enumerate in about a second. Nothing is cached and nothing is written.
- `harness_transcript(id)` parses one session into `StoredMessage { role, text, reasoning,
  tools[] }`, with each tool result attached to the call that produced it by id.

Both are read-only. Nothing in this module writes to a harness store.

## Format detection is by shape, not by name

This is the important design decision. These formats converge, and they converge faster
than a name list survives:

- **OMP** is a Pi fork and writes byte-identical `type: "message"` records. An earlier
  version matched on the harness name (`"pi"`), so every OMP message was silently dropped
  while the session still appeared in the list.
- **CommandCode** still writes its old flat `{role, content}` record in older files, but
  current sessions use the Pi-family `{type: "session"|"message", message: {role, content}}`
  shape. The very session that asked for this feature is stored that way.

So `is_pi_family_record` detects the record shape, and the old flat shape remains a
fallback. A harness that changes format again degrades to "zero messages for that one
harness" rather than taking the reader down, and the ignored test below catches it.

## Limits, and what "truncated" means

- Transcripts up to **8 MB** are read in full. Larger ones are read from the start and cut
  off, with `truncated: true`, rather than refused: an 11 MB OMP session still has
  thousands of useful early messages.
- At most **4,000 messages** and **32 KB of text** per message.
- Hermes rows that are inactive *and* not compacted are skipped, because a compaction
  summary already represents them; showing both would double the transcript.
- Claude `isSidechain` records are skipped: they belong to a subagent, not this thread.

## Known limits

1. **Compacted sessions show less than you saw.** When a harness compacts, it drops
   messages from the file. The reader shows what is there. This is the one thing an
   Agni-owned store would have solved, and it was judged not worth a second copy of
   every transcript.
2. **cwd is guessed from the folder name** when a file has no session header. Pi encodes
   the path (`--D--Agni--` → `D:\Agni`); that is exact for the drive and directories but
   cannot represent a trailing dot or unusual characters.
3. **Search is over titles and folders**, not message bodies. Full-text search would need
   an index, which is the thing this design exists to avoid.

## Verification

- 9 Rust unit tests on synthetic fixtures: Pi, OMP-as-Pi-family, Claude with tool results,
  CommandCode in both shapes, sidechain skipping, path decoding, truncation, size cap,
  unknown ids.
- 16 frontend tests on the pure filter/sort/format helpers.
- **One ignored test reads the real stores on this machine** and asserts every harness
  produces at least one session and a non-empty transcript:

  ```
  cd src-tauri && cargo test --locked reads_real_stores -- --ignored --nocapture
  ```

  Last run: `{claude: 35, commandcode: 281, hermes: 279, omp: 229, pi: 689}` sessions, and
  all five opened with real content (Claude 2, CommandCode 331, Hermes 150, OMP 118, Pi 67
  messages in the sampled sessions).

That ignored test is the one that matters. Both bugs found in this module (OMP dropped,
CommandCode shape changed) were found by it, not by the fixtures.

## UI

`src/modules/agent-panel/AgentHistoryPanel.tsx`, reached from the clock icon in the
threads sidebar: search by title/folder, filter by harness, optionally scope to the
current folder, and open any session to read it (role, reasoning, text, tool calls and
their output). Read-only, no resume: opening a past session here does not push it into a
live harness. Resuming a specific past session through its own harness is a separate
feature and is not implemented.
