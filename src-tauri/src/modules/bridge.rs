//! Loopback MCP server that exposes Agni itself to the agent running inside it.
//!
//! This is the one place in the app that accepts inbound requests, so the surface
//! is deliberately narrow: bound to loopback on an ephemeral port, one route, a
//! bearer token, a body cap, and an allowlist of tool names. Tools that need the
//! UI round-trip to the webview through a Tauri event and block on a bounded
//! channel; the webview always answers, even for names it does not know, so a
//! call can never hang a session.
//!
//! Tokens are per session, not per launch: the token carried by an ACP session's
//! `mcpServers` entry identifies which workspace root and permission mode apply.
//! That keeps two threads on different projects from sharing a root, and lets a
//! supervised session get a smaller tool surface than an auto one.
//!
//! Dispatch is a pure function of (root, mode, name, args) plus an injected host
//! callback, so every rule is unit-testable without a window.
//!
//! Contract: `docs/agent-bridge.md`.

use std::collections::HashMap;
use std::hash::{BuildHasher, Hasher};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tauri::Emitter;

const MAX_BODY_BYTES: usize = 1024 * 1024;
const MAX_HEADER_BYTES: usize = 16 * 1024;
const HOST_TOOL_TIMEOUT: Duration = Duration::from_secs(8);
const MAX_READ_BYTES: u64 = 256 * 1024;
const MAX_SEARCH_HITS: usize = 60;
const MAX_HITS_PER_FILE: usize = 8;
const TOOL_EVENT: &str = "agni://tool-call";
const PROTOCOL_VERSION: &str = "2025-06-18";
/// A session token stops working once its ACP session is gone and no request
/// has arrived for this long, so a long-lived app does not accumulate grants.
const SESSION_TTL: Duration = Duration::from_secs(12 * 60 * 60);

/// Every tool the bridge will answer. Anything else is refused before it can
/// reach the webview.
const TOOL_NAMES: [&str; 17] = [
    "agni_get_context",
    "agni_read_file",
    "agni_search_workspace",
    "agni_open_file",
    "agni_show_diff",
    "agni_ask_user",
    "agni_notify",
    "agni_read_memory",
    "agni_design_list",
    "agni_design_read",
    "agni_design_write",
    "agni_design_delete",
    "agni_design_comments",
    "agni_spawn_thread",
    "agni_set_title",
    "agni_run_project",
    "agni_preview_file",
];

/// Tools that read the workspace in-process. They never touch the UI, so they
/// work even when the panel is closed, and they are offered in every mode.
const READ_TOOLS: [&str; 3] = [
    "agni_read_file",
    "agni_search_workspace",
    "agni_read_memory",
];

/// Artboard tools. They only ever resolve inside `.agni/design`, which is why
/// they need no UI round-trip and are offered in every permission mode.
const DESIGN_TOOLS: [&str; 5] = [
    "agni_design_list",
    "agni_design_read",
    "agni_design_write",
    "agni_design_delete",
    "agni_design_comments",
];

/// Tools that act through the UI. `supervised` sessions only get the harmless
/// ones; anything that changes what the user sees needs a mode that lets the
/// agent act on its own.
const HOST_TOOLS: [&str; 9] = [
    "agni_get_context",
    "agni_open_file",
    "agni_show_diff",
    "agni_ask_user",
    "agni_notify",
    "agni_spawn_thread",
    "agni_set_title",
    "agni_run_project",
    "agni_preview_file",
];

/// Host tools a `supervised` session may not use: they move the user's view,
/// interrupt them, or start new work. Asking a question is allowed, because
/// that is cooperation.
const MODE_GATED_TOOLS: [&str; 6] = [
    "agni_open_file",
    "agni_show_diff",
    "agni_notify",
    "agni_spawn_thread",
    "agni_run_project",
    "agni_preview_file",
];

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeInfo {
    pub url: String,
    pub token: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostReply {
    pub request_id: String,
    #[serde(default)]
    pub ok: bool,
    #[serde(default)]
    pub result: Option<Value>,
    #[serde(default)]
    pub error: Option<String>,
}

struct PendingCall {
    reply: Sender<HostReply>,
}

/// One ACP session's grant: its workspace root, permission mode and how deep
/// it sits in the agent-spawned thread chain.
struct SessionGrant {
    root: Option<PathBuf>,
    mode: String,
    depth: u32,
    session_key: String,
    last_used: std::time::Instant,
}

/// A grant as the dispatcher sees it.
struct GrantView {
    root: Option<PathBuf>,
    mode: String,
    depth: u32,
    session_key: String,
}

/// Per-session grants, keyed by the token carried in that session's
/// `mcpServers` header. Split out from the server so the scoping rules can be
/// tested without a window handle.
#[derive(Default)]
struct SessionGrants {
    entries: Mutex<HashMap<String, SessionGrant>>,
}

impl SessionGrants {
    fn insert(
        &self,
        token: String,
        root: Option<PathBuf>,
        mode: String,
        depth: u32,
        session_key: String,
    ) -> Result<(), String> {
        let mut entries = self.entries.lock().map_err(|_| "bridge state poisoned")?;
        entries.retain(|_, grant| grant.last_used.elapsed() < SESSION_TTL);
        entries.insert(
            token,
            SessionGrant {
                root,
                mode,
                depth,
                session_key,
                last_used: std::time::Instant::now(),
            },
        );
        Ok(())
    }

    /// The grant for a token, if it is still valid. Expired entries are dropped.
    fn get(&self, token: &str) -> Option<GrantView> {
        let mut entries = self.entries.lock().ok()?;
        entries.retain(|_, grant| grant.last_used.elapsed() < SESSION_TTL);
        let grant = entries.get_mut(token)?;
        grant.last_used = std::time::Instant::now();
        Some(GrantView {
            root: grant.root.clone(),
            mode: grant.mode.clone(),
            depth: grant.depth,
            session_key: grant.session_key.clone(),
        })
    }

    fn remove(&self, token: &str) -> Result<(), String> {
        let mut entries = self.entries.lock().map_err(|_| "bridge state poisoned")?;
        entries.remove(token);
        Ok(())
    }

    /// Widen or narrow an existing grant when the user changes the permission
    /// mode mid-session. Returns whether the token is still valid.
    fn set_mode(&self, token: &str, mode: String) -> Result<bool, String> {
        let mut entries = self.entries.lock().map_err(|_| "bridge state poisoned")?;
        let Some(grant) = entries.get_mut(token) else {
            return Ok(false);
        };
        grant.mode = mode;
        grant.last_used = std::time::Instant::now();
        Ok(true)
    }
}

struct BridgeInner {
    info: BridgeInfo,
    app: tauri::AppHandle,
    sessions: SessionGrants,
    pending: Mutex<HashMap<String, PendingCall>>,
    request_seq: AtomicU64,
    running: AtomicBool,
}

impl BridgeInner {
    fn next_id(&self) -> String {
        format!(
            "bridge-{}",
            self.request_seq.fetch_add(1, Ordering::Relaxed)
        )
    }

    /// Emit a tool call to the webview and wait for its answer. A timeout is
    /// reported to the agent as a tool error rather than hanging the session.
    /// `depth` tells the webview how deep the calling thread sits in the
    /// agent-spawned chain, so it can refuse a spawn that would nest.
    fn host_call(&self, name: &str, args: &Value, depth: u32, session_key: &str) -> Result<Value, String> {
        let request_id = self.next_id();
        let (tx, rx): (Sender<HostReply>, Receiver<HostReply>) = mpsc::channel();
        {
            let mut pending = self.pending.lock().map_err(|_| "bridge state poisoned")?;
            pending.insert(request_id.clone(), PendingCall { reply: tx });
        }
        self.app
            .emit(
                TOOL_EVENT,
                json!({
                    "requestId": request_id,
                    "name": name,
                    "args": args,
                    "depth": depth,
                    "sessionKey": session_key,
                }),
            )
            .map_err(|e| format!("cannot reach the Agni window: {e}"))?;
        match rx.recv_timeout(HOST_TOOL_TIMEOUT) {
            Ok(reply) if reply.ok => Ok(reply.result.unwrap_or(Value::Null)),
            Ok(reply) => Err(reply
                .error
                .unwrap_or_else(|| "Agni declined the request".to_string())),
            Err(RecvTimeoutError::Timeout) => {
                if let Ok(mut pending) = self.pending.lock() {
                    pending.remove(&request_id);
                }
                Err("Agni did not answer in time".to_string())
            }
            Err(RecvTimeoutError::Disconnected) => Err("the Agni window went away".to_string()),
        }
    }
}

#[derive(Default)]
pub struct BridgeState {
    inner: Mutex<Option<Arc<BridgeInner>>>,
}

impl BridgeState {
    fn current(&self) -> Option<Arc<BridgeInner>> {
        self.inner.lock().ok().and_then(|guard| guard.clone())
    }
}

/// Start the loopback server. Idempotent: a second call returns the running
/// instance instead of binding another port.
#[tauri::command]
pub fn bridge_start(
    app: tauri::AppHandle,
    state: tauri::State<'_, BridgeState>,
) -> Result<BridgeInfo, String> {
    let mut slot = state.inner.lock().map_err(|_| "bridge state poisoned")?;
    if let Some(inner) = slot.as_ref() {
        return Ok(inner.info.clone());
    }
    let listener = TcpListener::bind(SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 0))
        .map_err(|e| format!("cannot bind the loopback bridge: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("cannot read the bridge address: {e}"))?
        .port();
    let inner = Arc::new(BridgeInner {
        info: BridgeInfo {
            url: format!("http://127.0.0.1:{port}/mcp"),
            token: random_token(),
        },
        app,
        sessions: SessionGrants::default(),
        pending: Mutex::new(HashMap::new()),
        request_seq: AtomicU64::new(0),
        running: AtomicBool::new(true),
    });
    let accept = Arc::clone(&inner);
    thread::Builder::new()
        .name("agni-bridge".into())
        .spawn(move || accept_loop(listener, accept))
        .map_err(|e| format!("cannot start the bridge thread: {e}"))?;
    let info = inner.info.clone();
    *slot = Some(inner);
    log::info!("bridge listening on {}", info.url);
    Ok(info)
}

#[tauri::command]
pub fn bridge_stop(state: tauri::State<'_, BridgeState>) -> Result<(), String> {
    let mut slot = state.inner.lock().map_err(|_| "bridge state poisoned")?;
    if let Some(inner) = slot.take() {
        inner.running.store(false, Ordering::Relaxed);
    }
    Ok(())
}

/// Mint a grant for one ACP session. The returned token goes into that session's
/// `mcpServers` header and nowhere else, so tools act on that session's root and
/// obey that session's permission mode.
#[tauri::command]
pub fn bridge_grant_session(
    state: tauri::State<'_, BridgeState>,
    cwd: String,
    mode: String,
    depth: Option<u32>,
    session_key: Option<String>,
) -> Result<String, String> {
    let Some(inner) = state.current() else {
        return Err("the bridge is not running".into());
    };
    let root = if cwd.trim().is_empty() {
        None
    } else {
        Some(
            std::fs::canonicalize(&cwd)
                .map_err(|e| format!("workspace root is not accessible: {e}"))?,
        )
    };
    let token = random_token();
    inner
        .sessions
        .insert(
            token.clone(),
            root,
            mode,
            depth.unwrap_or(0),
            session_key.unwrap_or_default(),
        )?;
    Ok(token)
}

/// Drop one session's grant when its panel closes.
#[tauri::command]
pub fn bridge_release_session(
    state: tauri::State<'_, BridgeState>,
    token: String,
) -> Result<(), String> {
    let Some(inner) = state.current() else {
        return Ok(());
    };
    inner.sessions.remove(&token)
}

/// Update a live grant when the session's permission mode changes, so a mode
/// switch takes effect without restarting the harness.
#[tauri::command]
pub fn bridge_set_mode(
    state: tauri::State<'_, BridgeState>,
    token: String,
    mode: String,
) -> Result<(), String> {
    let Some(inner) = state.current() else {
        return Ok(());
    };
    inner.sessions.set_mode(&token, mode)?;
    Ok(())
}

/// The webview's answer to a host tool call. A late reply after the timeout is
/// dropped; the agent already received an error for it.
#[tauri::command]
pub fn agni_tool_reply(
    state: tauri::State<'_, BridgeState>,
    reply: HostReply,
) -> Result<(), String> {
    let Some(inner) = state.current() else {
        return Ok(());
    };
    let pending = {
        let mut map = inner.pending.lock().map_err(|_| "bridge state poisoned")?;
        map.remove(&reply.request_id)
    };
    if let Some(call) = pending {
        let _ = call.reply.send(reply);
    }
    Ok(())
}

/// Declared tool descriptions. Kept in Rust so the schema the agent sees is
/// fixed at build time and cannot drift from the dispatch table.
fn tool_descriptors() -> Value {
    json!([
        {
            "name": "agni_get_context",
            "description": "Return the Agni workspace context: root folder, active file, the selected text, and the open tabs.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false }
        },
        {
            "name": "agni_read_file",
            "description": "Read a UTF-8 text file inside the workspace. Paths are relative to the workspace root. Fails on binaries and on files over 256 KiB.",
            "inputSchema": {
                "type": "object",
                "properties": { "path": { "type": "string", "description": "Workspace-relative path." } },
                "required": ["path"],
                "additionalProperties": false
            }
        },
        {
            "name": "agni_search_workspace",
            "description": "Search workspace file contents with a regular expression. Returns up to 60 matching lines with paths and line numbers.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "pattern": { "type": "string", "description": "Regular expression to search for." },
                    "glob": { "type": "array", "items": { "type": "string" }, "description": "Optional path globs, for example [\"**/*.ts\"]." },
                    "caseInsensitive": { "type": "boolean" }
                },
                "required": ["pattern"],
                "additionalProperties": false
            }
        },
        {
            "name": "agni_open_file",
            "description": "Open a file in an Agni editor tab so the user can see it, optionally scrolled to a line.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "path": { "type": "string" },
                    "line": { "type": "integer", "minimum": 1 }
                },
                "required": ["path"],
                "additionalProperties": false
            }
        },
        {
            "name": "agni_show_diff",
            "description": "Open the diff for a file in an Agni diff tab so the user can review it.",
            "inputSchema": {
                "type": "object",
                "properties": { "path": { "type": "string" } },
                "required": ["path"],
                "additionalProperties": false
            }
        },
        {
            "name": "agni_ask_user",
            "description": "Ask the user a question in the Agni panel and wait for their answer. Use it when you need a decision you cannot make yourself.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "question": { "type": "string" },
                    "options": { "type": "array", "items": { "type": "string" }, "description": "Optional preset answers." }
                },
                "required": ["question"],
                "additionalProperties": false
            }
        },
        {
            "name": "agni_notify",
            "description": "Show a short notice in Agni instead of ending your turn silently, for example when a long step finished.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "message": { "type": "string" },
                    "tone": { "type": "string", "enum": ["info", "warning"] }
                },
                "required": ["message"],
                "additionalProperties": false
            }
        },
        {
            "name": "agni_read_memory",
            "description": "Read the workspace's agent memory files (AGNI.md, AGENTS.md, CLAUDE.md, .cursorrules, .github/copilot-instructions.md) if they exist. Pass a path to read just one.",
            "inputSchema": {
                "type": "object",
                "properties": { "path": { "type": "string", "description": "Optional: one specific file to read." } },
                "additionalProperties": false
            }
        },
        {
            "name": "agni_design_list",
            "description": "List UI artboards in .agni/design. Artboards are ordinary HTML files, so diffs and review already cover them.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false }
        },
        {
            "name": "agni_design_read",
            "description": "Read one HTML artboard from .agni/design.",
            "inputSchema": {
                "type": "object",
                "properties": { "name": { "type": "string", "description": "Artboard file name, for example dashboard.html." } },
                "required": ["name"],
                "additionalProperties": false
            }
        },
        {
            "name": "agni_design_write",
            "description": "Create or replace one HTML artboard in .agni/design. Self-contained HTML only (no build step): inline CSS, optional inline SVG. Scripts are not executed in the review surface.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Artboard file name, for example dashboard.html." },
                    "html": { "type": "string" }
                },
                "required": ["name", "html"],
                "additionalProperties": false
            }
        },
        {
            "name": "agni_design_delete",
            "description": "Delete one artboard from .agni/design.",
            "inputSchema": {
                "type": "object",
                "properties": { "name": { "type": "string" } },
                "required": ["name"],
                "additionalProperties": false
            }
        },
        {
            "name": "agni_design_comments",
            "description": "Read the user's element comments on artboards: a JSON file of {name, selector, label, note, rect} entries written by the review surface.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false }
        },
        {
            "name": "agni_set_title",
            "description": "Set this thread's short display title. A title the user renamed stays authoritative.",
            "inputSchema": {
                "type": "object",
                "properties": { "title": { "type": "string", "description": "1-120 characters." } },
                "required": ["title"],
                "additionalProperties": false
            }
        },
        {
            "name": "agni_spawn_thread",
            "description": "Open a new Agni agent thread with this prompt, in the same workspace root. The user watches it as a sibling thread; you cannot read its replies. Use it for independent work you want to run in parallel. A thread that was itself spawned cannot spawn further.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "prompt": { "type": "string", "description": "What the new thread should do." },
                    "agent": { "type": "string", "description": "Optional harness id; defaults to the calling thread's harness." },
                    "title": { "type": "string", "description": "Optional short tab title." }
                },
                "required": ["prompt"],
                "additionalProperties": false
            }
        }
        ,
        {
            "name": "agni_run_project",
            "description": "Run the project's declared .agni/run.json command in the terminal dock and open its preview when it answers.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false }
        },
        {
            "name": "agni_preview_file",
            "description": "Open a file from this project in Agni's preview surface.",
            "inputSchema": {
                "type": "object",
                "properties": { "path": { "type": "string", "description": "Project-relative file path." } },
                "required": ["path"],
                "additionalProperties": false
            }
        }
    ])
}

fn is_known_tool(name: &str) -> bool {
    TOOL_NAMES.contains(&name)
}

/// True when a session in `mode` may use `tool`. Unknown modes fail closed to
/// the supervised rule, so a typo cannot widen access.
fn mode_allows(tool: &str, mode: &str) -> bool {
    if READ_TOOLS.contains(&tool) || DESIGN_TOOLS.contains(&tool) {
        return true;
    }
    if !MODE_GATED_TOOLS.contains(&tool) {
        return true;
    }
    matches!(mode, "auto" | "full-access")
}

/// Pure dispatch. `host` is only called for UI tools, so read tools can be
/// tested with a callback that fails the test if it is ever reached.
fn dispatch_tool(
    root: Option<&Path>,
    mode: &str,
    name: &str,
    args: &Value,
    host: &mut dyn FnMut(&str, &Value) -> Result<Value, String>,
) -> Result<Value, String> {
    if !is_known_tool(name) {
        return Err(format!("unknown Agni tool: {name}"));
    }
    if !mode_allows(name, mode) {
        return Err(format!(
            "agni_* tool {name} needs the Auto or Full access permission mode; this session is {mode}"
        ));
    }
    if HOST_TOOLS.contains(&name) {
        return host(name, args);
    }
    let root = root.ok_or("Agni has no active workspace for this session")?;
    match name {
        "agni_read_file" => {
            let path = args
                .get("path")
                .and_then(Value::as_str)
                .ok_or("agni_read_file needs a path")?;
            read_file(root, path)
        }
        "agni_read_memory" => {
            let wanted = args.get("path").and_then(Value::as_str);
            read_memory(root, wanted)
        }
        "agni_design_list" => design_list(root),
        "agni_design_read" => design_read(root, args),
        "agni_design_write" => design_write(root, args),
        "agni_design_delete" => design_delete(root, args),
        "agni_design_comments" => design_comments(root),
        other => {
            debug_assert!(READ_TOOLS.contains(&other));
            let pattern = args
                .get("pattern")
                .and_then(Value::as_str)
                .ok_or("agni_search_workspace needs a pattern")?;
            let globs: Vec<String> = args
                .get("glob")
                .and_then(Value::as_array)
                .map(|items| {
                    items
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::to_string)
                        .collect()
                })
                .unwrap_or_default();
            let case_insensitive = args
                .get("caseInsensitive")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            search_workspace(root, pattern, &globs, case_insensitive)
        }
    }
}

fn read_file(root: &Path, relative: &str) -> Result<Value, String> {
    let target = safe_join(root, relative)?;
    let meta = std::fs::metadata(&target).map_err(|e| format!("cannot stat {relative}: {e}"))?;
    if !meta.is_file() {
        return Err(format!("{relative} is not a file"));
    }
    if meta.len() > MAX_READ_BYTES {
        return Err(format!(
            "{relative} is {} bytes, over the {MAX_READ_BYTES} byte bridge limit",
            meta.len()
        ));
    }
    let bytes = std::fs::read(&target).map_err(|e| format!("cannot read {relative}: {e}"))?;
    let text = String::from_utf8(bytes).map_err(|_| format!("{relative} is not UTF-8 text"))?;
    Ok(json!({ "path": relative, "content": text }))
}

/// The workspace's agent memory files, or one of them when `wanted` is given.
/// Bounded per file so one runaway memory file cannot fill the context window.
fn read_memory(root: &Path, wanted: Option<&str>) -> Result<Value, String> {
    const CANDIDATES: [&str; 5] = [
        "AGNI.md",
        "AGENTS.md",
        "CLAUDE.md",
        ".cursorrules",
        ".github/copilot-instructions.md",
    ];
    const CAP: u64 = 64 * 1024;

    let names: Vec<&str> = match wanted {
        Some(path) => {
            let match_index = CANDIDATES.iter().find(|name| **name == path);
            vec![*match_index
                .ok_or_else(|| format!("{path} is not one of the workspace memory files"))?]
        }
        None => CANDIDATES.to_vec(),
    };

    let mut files = Vec::new();
    for name in names {
        let target = match safe_join(root, name) {
            Ok(target) => target,
            Err(_) => continue, // absent is normal, not an error
        };
        let Ok(meta) = std::fs::metadata(&target) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        let bytes = std::fs::read(&target).map_err(|e| format!("cannot read {name}: {e}"))?;
        let clipped = bytes.len() as u64 > CAP;
        let text = String::from_utf8(if clipped {
            bytes[..CAP as usize].to_vec()
        } else {
            bytes
        });
        let Ok(text) = text else {
            continue; // a binary file is not a memory file
        };
        files.push(json!({
            "path": name,
            "bytes": meta.len(),
            "truncated": clipped,
            "content": text,
        }));
    }

    if files.is_empty() {
        return Ok(json!({ "files": [], "note": "This workspace has no memory files." }));
    }
    Ok(json!({ "files": files }))
}

const DESIGN_RELATIVE: &str = ".agni/design";
const MAX_ARTBOARD_BYTES: usize = 256 * 1024;
const MAX_ARTBOARDS: usize = 60;

/// Normalizes a user or agent supplied artboard name to `<stem>.html`. Only a
/// flat, plain name is accepted, so an artboard tool can never leave its folder.
fn design_file_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 100 {
        return Err("artboard name must be 1-100 characters".into());
    }
    if trimmed.contains('/') || trimmed.contains('\\') || trimmed.contains("..") {
        return Err("artboard name must not contain path separators".into());
    }
    let stem = trimmed.strip_suffix(".html").unwrap_or(trimmed);
    if stem.is_empty() || stem.starts_with('.') {
        return Err("artboard name must be a visible file name".into());
    }
    if !stem
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | ' '))
    {
        return Err("artboard name may only contain letters, digits, spaces, '-' and '_'".into());
    }
    Ok(format!("{stem}.html"))
}

fn design_list(root: &Path) -> Result<Value, String> {
    let dir = root.join(DESIGN_RELATIVE);
    if !dir.is_dir() {
        return Ok(json!({ "artboards": [], "note": "No artboards yet." }));
    }
    let mut artboards = Vec::new();
    let mut entries: Vec<_> = std::fs::read_dir(&dir)
        .map_err(|e| format!("cannot list {DESIGN_RELATIVE}: {e}"))?
        .filter_map(Result::ok)
        .collect();
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let Ok(name) = entry.file_name().into_string() else {
            continue;
        };
        if !name.ends_with(".html") || name.starts_with('.') {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        artboards.push(json!({
            "name": name,
            "bytes": meta.len(),
            "modified": meta.modified().ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0),
        }));
        if artboards.len() >= MAX_ARTBOARDS {
            break;
        }
    }
    Ok(json!({ "artboards": artboards }))
}

fn design_read(root: &Path, args: &Value) -> Result<Value, String> {
    let name = args
        .get("name")
        .and_then(Value::as_str)
        .ok_or("agni_design_read needs a name")?;
    let file = design_file_name(name)?;
    let target = root.join(DESIGN_RELATIVE).join(&file);
    let meta = std::fs::metadata(&target)
        .map_err(|_| format!("no artboard named {file}; call agni_design_list"))?;
    if meta.len() as usize > MAX_ARTBOARD_BYTES {
        return Err(format!(
            "{file} is over the {MAX_ARTBOARD_BYTES} byte artboard limit"
        ));
    }
    let text = std::fs::read_to_string(&target).map_err(|e| format!("cannot read {file}: {e}"))?;
    Ok(json!({ "name": file, "path": format!("{DESIGN_RELATIVE}/{file}"), "html": text }))
}

fn design_write(root: &Path, args: &Value) -> Result<Value, String> {
    let name = args
        .get("name")
        .and_then(Value::as_str)
        .ok_or("agni_design_write needs a name")?;
    let html = args
        .get("html")
        .and_then(Value::as_str)
        .ok_or("agni_design_write needs html")?;
    let file = design_file_name(name)?;
    if html.len() > MAX_ARTBOARD_BYTES {
        return Err(format!(
            "html is over the {MAX_ARTBOARD_BYTES} byte artboard limit"
        ));
    }
    let dir = root.join(DESIGN_RELATIVE);
    std::fs::create_dir_all(&dir).map_err(|e| format!("cannot create {DESIGN_RELATIVE}: {e}"))?;
    let target = dir.join(&file);
    std::fs::write(&target, html).map_err(|e| format!("cannot write {file}: {e}"))?;
    Ok(json!({ "name": file, "path": format!("{DESIGN_RELATIVE}/{file}") }))
}

fn design_delete(root: &Path, args: &Value) -> Result<Value, String> {
    let name = args
        .get("name")
        .and_then(Value::as_str)
        .ok_or("agni_design_delete needs a name")?;
    let file = design_file_name(name)?;
    let target = root.join(DESIGN_RELATIVE).join(&file);
    std::fs::remove_file(&target).map_err(|e| format!("cannot delete {file}: {e}"))?;
    Ok(json!({ "name": file, "deleted": true }))
}

fn design_comments(root: &Path) -> Result<Value, String> {
    let target = root.join(DESIGN_RELATIVE).join("comments.json");
    let text = match std::fs::read_to_string(&target) {
        Ok(text) => text,
        Err(_) => return Ok(json!({ "comments": [] })),
    };
    if text.len() as u64 > MAX_READ_BYTES {
        return Err("comments.json is over the read limit".into());
    }
    let value: Value =
        serde_json::from_str(&text).map_err(|e| format!("comments.json is not valid JSON: {e}"))?;
    Ok(json!({ "comments": value }))
}

fn search_workspace(
    root: &Path,
    pattern: &str,
    globs: &[String],
    case_insensitive: bool,
) -> Result<Value, String> {
    if !root.is_dir() {
        return Err("Agni has no active workspace for this session".into());
    }
    let matcher = grep_regex::RegexMatcherBuilder::new()
        .case_insensitive(case_insensitive)
        .build(pattern)
        .map_err(|e| format!("bad regex: {e}"))?;

    let glob_set = if globs.is_empty() {
        None
    } else {
        let mut builder = globset::GlobSetBuilder::new();
        for glob in globs {
            builder.add(globset::Glob::new(glob).map_err(|e| format!("bad glob {glob:?}: {e}"))?);
        }
        Some(builder.build().map_err(|e| e.to_string())?)
    };

    let mut hits: Vec<Value> = Vec::new();
    let mut truncated = false;
    let walker = ignore::WalkBuilder::new(root)
        .standard_filters(true)
        .max_filesize(Some(MAX_READ_BYTES))
        .build();

    'outer: for entry in walker.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if let Some(set) = &glob_set {
            if !set.is_match(path) {
                continue;
            }
        }
        let mut found: Vec<(u64, String)> = Vec::new();
        let mut searcher = grep_searcher::SearcherBuilder::new()
            .binary_detection(grep_searcher::BinaryDetection::quit(b'\x00'))
            .build();
        let _ = searcher.search_path(
            &matcher,
            path,
            grep_searcher::sinks::UTF8(|line, text| {
                found.push((line, text.trim_end().to_string()));
                Ok(found.len() < MAX_HITS_PER_FILE)
            }),
        );
        for (line, text) in found {
            if hits.len() >= MAX_SEARCH_HITS {
                truncated = true;
                break 'outer;
            }
            let rel = path
                .strip_prefix(root)
                .unwrap_or(path)
                .to_string_lossy()
                .replace('\\', "/");
            hits.push(json!({ "path": rel, "line": line, "text": text }));
        }
    }
    Ok(json!({ "hits": hits, "truncated": truncated }))
}

/// Resolve a workspace-relative path and refuse anything that leaves the root,
/// including through a symlink.
fn safe_join(root: &Path, relative: &str) -> Result<PathBuf, String> {
    if root.as_os_str().is_empty() {
        return Err("Agni has no active workspace for this session".into());
    }
    if relative.trim().is_empty() {
        return Err("empty path".into());
    }
    if Path::new(relative).is_absolute() {
        return Err("paths must be relative to the workspace root".into());
    }
    let canonical = std::fs::canonicalize(root.join(relative))
        .map_err(|e| format!("cannot resolve {relative}: {e}"))?;
    let canonical_root =
        std::fs::canonicalize(root).map_err(|e| format!("workspace root is gone: {e}"))?;
    if !canonical.starts_with(&canonical_root) {
        return Err(format!("{relative} escapes the workspace"));
    }
    Ok(canonical)
}

fn random_token() -> String {
    // Loopback-only, per session, and short-lived, so OS entropy plus a
    // monotonic clock and a fresh allocation address is enough. No new
    // dependency for this.
    let mut hash = Sha256::new();
    hash.update(
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
            .to_le_bytes(),
    );
    hash.update(std::process::id().to_le_bytes());
    let marker = Box::new(0u8);
    hash.update((&*marker as *const u8 as usize).to_le_bytes());
    hash.update(
        std::collections::hash_map::RandomState::new()
            .build_hasher()
            .finish()
            .to_le_bytes(),
    );
    hash.finalize()[..24]
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn accept_loop(listener: TcpListener, inner: Arc<BridgeInner>) {
    for stream in listener.incoming() {
        if !inner.running.load(Ordering::Relaxed) {
            break;
        }
        let Ok(stream) = stream else { continue };
        let inner = Arc::clone(&inner);
        thread::spawn(move || {
            let _ = handle_connection(stream, &inner);
        });
    }
}

struct Request {
    method: String,
    path: String,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

impl Request {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(key, _)| key.eq_ignore_ascii_case(name))
            .map(|(_, value)| value.as_str())
    }
}

fn read_request(stream: &mut TcpStream) -> Result<Request, String> {
    let mut reader = BufReader::new(stream.try_clone().map_err(|e| e.to_string())?);
    let mut request_line = String::new();
    reader
        .read_line(&mut request_line)
        .map_err(|e| format!("bad request line: {e}"))?;
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or_default().to_string();
    let path = parts.next().unwrap_or_default().to_string();

    let mut headers = Vec::new();
    let mut header_bytes = 0usize;
    loop {
        let mut line = String::new();
        let read = reader.read_line(&mut line).map_err(|e| e.to_string())?;
        if read == 0 || line == "\r\n" || line == "\n" {
            break;
        }
        header_bytes += line.len();
        if header_bytes > MAX_HEADER_BYTES {
            return Err("headers too large".into());
        }
        let trimmed = line.trim_end_matches(['\r', '\n']);
        if let Some((key, value)) = trimmed.split_once(':') {
            headers.push((key.trim().to_string(), value.trim().to_string()));
        }
    }

    let mut body = Vec::new();
    if let Some(length) = headers
        .iter()
        .find(|(key, _)| key.eq_ignore_ascii_case("content-length"))
        .and_then(|(_, value)| value.parse::<usize>().ok())
    {
        if length > MAX_BODY_BYTES {
            return Err("body too large".into());
        }
        body.resize(length, 0);
        reader
            .read_exact(&mut body)
            .map_err(|e| format!("truncated body: {e}"))?;
    }

    Ok(Request {
        method,
        path,
        headers,
        body,
    })
}

fn respond(stream: &mut TcpStream, status: u16, body: Value) -> std::io::Result<()> {
    let payload = body.to_string();
    let head = format!(
        "HTTP/1.1 {status} {}\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\ncache-control: no-store\r\n\r\n",
        reason(status),
        payload.len()
    );
    stream.write_all(head.as_bytes())?;
    stream.write_all(payload.as_bytes())?;
    stream.flush()
}

fn reason(status: u16) -> &'static str {
    match status {
        200 => "OK",
        202 => "Accepted",
        400 => "Bad Request",
        401 => "Unauthorized",
        404 => "Not Found",
        405 => "Method Not Allowed",
        413 => "Payload Too Large",
        _ => "Internal Server Error",
    }
}

fn handle_connection(mut stream: TcpStream, inner: &BridgeInner) -> Result<(), String> {
    stream
        .set_read_timeout(Some(Duration::from_secs(10)))
        .map_err(|e| e.to_string())?;
    stream
        .set_write_timeout(Some(Duration::from_secs(10)))
        .map_err(|e| e.to_string())?;

    let peer_ok = stream
        .peer_addr()
        .map(|addr| addr.ip().is_loopback())
        .unwrap_or(false);
    if !peer_ok {
        let _ = respond(&mut stream, 401, json!({ "error": "loopback only" }));
        return Ok(());
    }

    let request = match read_request(&mut stream) {
        Ok(request) => request,
        Err(message) => {
            let status = if message.contains("too large") {
                413
            } else {
                400
            };
            let _ = respond(&mut stream, status, json!({ "error": message }));
            return Ok(());
        }
    };

    // A web page in the user's browser can reach 127.0.0.1; a real MCP client
    // never sends Origin.
    if request.header("origin").is_some() {
        let _ = respond(
            &mut stream,
            401,
            json!({ "error": "origin is not accepted" }),
        );
        return Ok(());
    }
    let token = request
        .header("authorization")
        .and_then(|value| value.strip_prefix("Bearer "))
        .unwrap_or_default()
        .to_string();
    let Some(grant) = inner.sessions.get(&token) else {
        let _ = respond(&mut stream, 401, json!({ "error": "unauthorized" }));
        return Ok(());
    };
    let root = grant.root.clone();
    let mode = grant.mode.clone();
    let depth = grant.depth;
    let session_key = grant.session_key;
    if request.method != "POST" {
        let _ = respond(&mut stream, 405, json!({ "error": "POST only" }));
        return Ok(());
    }
    if request.path != "/mcp" {
        let _ = respond(&mut stream, 404, json!({ "error": "not found" }));
        return Ok(());
    }

    let message: Value = match serde_json::from_slice(&request.body) {
        Ok(value) => value,
        Err(error) => {
            let _ = respond(
                &mut stream,
                200,
                json!({"jsonrpc": "2.0", "id": null, "error": {"code": -32700, "message": format!("parse error: {error}")}}),
            );
            return Ok(());
        }
    };

    let batch = message.is_array();
    let messages: Vec<Value> = if batch {
        message.as_array().cloned().unwrap_or_default()
    } else {
        vec![message]
    };

    let mut replies: Vec<Value> = Vec::new();
    for entry in messages {
        let Some(id) = entry.get("id").cloned() else {
            continue; // notifications get no reply
        };
        let method = entry
            .get("method")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();
        let params = entry.get("params").cloned().unwrap_or(Value::Null);
        let result = match method.as_str() {
            "initialize" => Ok(json!({
                "protocolVersion": params.get("protocolVersion").and_then(Value::as_str).unwrap_or(PROTOCOL_VERSION),
                "capabilities": { "tools": { "listChanged": false } },
                "serverInfo": { "name": "agni", "title": "Agni", "version": env!("CARGO_PKG_VERSION") }
            })),
            "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({ "tools": tool_descriptors() })),
            "tools/call" => {
                let name = params
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                let args = params.get("arguments").cloned().unwrap_or(json!({}));
                dispatch_tool(root.as_deref(), &mode, name, &args, &mut |name, args| {
                    inner.host_call(name, args, depth, &session_key)
                })
            }
            other => {
                replies.push(json!({
                    "jsonrpc": "2.0", "id": id,
                    "error": { "code": -32601, "message": format!("method not found: {other}") }
                }));
                continue;
            }
        };
        replies.push(match result {
            Ok(value) => json!({ "jsonrpc": "2.0", "id": id, "result": value }),
            Err(message) => {
                // Tool failures are results with isError, per MCP, so the agent
                // can read the reason and recover instead of the call exploding.
                json!({
                    "jsonrpc": "2.0", "id": id,
                    "result": {
                        "content": [{ "type": "text", "text": message }],
                        "isError": true
                    }
                })
            }
        });
    }

    if replies.is_empty() {
        let _ = respond(&mut stream, 202, json!({}));
    } else {
        let body = if batch {
            Value::Array(replies)
        } else {
            replies.remove(0)
        };
        let _ = respond(&mut stream, 200, body);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn no_host(_: &str, _: &Value) -> Result<Value, String> {
        panic!("read tools must not reach the host");
    }

    fn design_workspace(label: &str) -> std::path::PathBuf {
        let mut dir = std::env::temp_dir();
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        dir.push(format!(
            "agni-bridge-{label}-{nanos}-{}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).expect("create workspace");
        dir
    }

    #[test]
    fn design_names_stay_flat_and_html_only() {
        assert_eq!(design_file_name("dashboard").unwrap(), "dashboard.html");
        assert_eq!(design_file_name("login.html").unwrap(), "login.html");
        assert!(design_file_name("../escape").is_err());
        assert!(design_file_name("a/b").is_err());
        assert!(design_file_name(".hidden").is_err());
        assert!(design_file_name("").is_err());
        assert!(design_file_name("weird!.html").is_err());
    }

    #[test]
    fn design_artboards_round_trip_inside_the_folder() {
        let root = design_workspace("design");
        let mut host = no_host;
        let written = dispatch_tool(
            Some(&root),
            "supervised",
            "agni_design_write",
            &json!({ "name": "home", "html": "<html><body>hi</body></html>" }),
            &mut host,
        )
        .expect("write works without approval");
        assert_eq!(written["path"], ".agni/design/home.html");

        let listed = dispatch_tool(
            Some(&root),
            "supervised",
            "agni_design_list",
            &json!({}),
            &mut host,
        )
        .expect("list");
        assert_eq!(listed["artboards"][0]["name"], "home.html");

        let read = dispatch_tool(
            Some(&root),
            "supervised",
            "agni_design_read",
            &json!({ "name": "home.html" }),
            &mut host,
        )
        .expect("read");
        assert!(read["html"].as_str().unwrap().contains("hi"));

        let comments = dispatch_tool(
            Some(&root),
            "supervised",
            "agni_design_comments",
            &json!({}),
            &mut host,
        )
        .expect("comments");
        assert_eq!(comments["comments"], json!([]));

        dispatch_tool(
            Some(&root),
            "supervised",
            "agni_design_delete",
            &json!({ "name": "home" }),
            &mut host,
        )
        .expect("delete");
        assert!(!root.join(DESIGN_RELATIVE).join("home.html").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn design_tools_refuse_traversal() {
        let root = design_workspace("traversal");
        let mut host = no_host;
        let err = dispatch_tool(
            Some(&root),
            "auto",
            "agni_design_write",
            &json!({ "name": "../evil.html", "html": "x" }),
            &mut host,
        )
        .expect_err("must refuse");
        assert!(err.contains("path separators") || err.contains("must not"));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn unknown_tools_are_refused() {
        let mut host = no_host;
        let err = dispatch_tool(None, "auto", "agni_rm_rf", &json!({}), &mut host)
            .expect_err("must refuse");
        assert!(err.contains("unknown Agni tool"));
    }

    #[test]
    fn host_tools_go_to_the_webview() {
        let mut host = |name: &str, _: &Value| Ok(json!({ "forwarded": name }));
        let value = dispatch_tool(
            None,
            "auto",
            "agni_open_file",
            &json!({"path": "README.md"}),
            &mut host,
        )
        .expect("forwarded");
        assert_eq!(value["forwarded"], "agni_open_file");
    }

    #[test]
    fn spawn_thread_reaches_the_webview_as_a_host_tool() {
        let mut host = |name: &str, _: &Value| Ok(json!({ "forwarded": name }));
        let value = dispatch_tool(
            None,
            "auto",
            "agni_spawn_thread",
            &json!({ "prompt": "look at the flaky test" }),
            &mut host,
        )
        .expect("forwarded");
        assert_eq!(value["forwarded"], "agni_spawn_thread");
        assert!(mode_allows("agni_spawn_thread", "auto"));
        assert!(!mode_allows("agni_spawn_thread", "supervised"));
    }

    #[test]
    fn read_tools_fail_closed_without_a_root() {
        let mut host = no_host;
        let err = dispatch_tool(
            None,
            "auto",
            "agni_read_file",
            &json!({"path": "a.txt"}),
            &mut host,
        )
        .expect_err("must fail");
        assert!(err.contains("no active workspace"));
    }

    #[test]
    fn read_tools_are_allowed_in_every_mode() {
        for mode in [
            "supervised",
            "accept-edits",
            "auto",
            "full-access",
            "nonsense",
        ] {
            assert!(mode_allows("agni_read_file", mode), "{mode}");
            assert!(mode_allows("agni_search_workspace", mode), "{mode}");
        }
    }

    #[test]
    fn view_changing_tools_need_an_acting_mode() {
        for tool in MODE_GATED_TOOLS {
            assert!(!mode_allows(tool, "supervised"), "{tool}");
            assert!(!mode_allows(tool, "accept-edits"), "{tool}");
            assert!(mode_allows(tool, "auto"), "{tool}");
            assert!(mode_allows(tool, "full-access"), "{tool}");
            // An unknown mode must not widen access.
            assert!(!mode_allows(tool, "typo"), "{tool}");
        }
    }

    #[test]
    fn asking_a_question_stays_available_when_supervised() {
        assert!(mode_allows("agni_ask_user", "supervised"));
        assert!(mode_allows("agni_get_context", "supervised"));
    }

    #[test]
    fn gated_tool_is_refused_before_reaching_the_host() {
        let mut host = no_host;
        let err = dispatch_tool(
            None,
            "supervised",
            "agni_open_file",
            &json!({"path": "README.md"}),
            &mut host,
        )
        .expect_err("must be gated");
        assert!(err.contains("Auto or Full access"));
    }

    #[test]
    fn absolute_and_escaping_paths_are_refused() {
        let dir = tempfile::tempdir().expect("temp dir");
        assert!(safe_join(dir.path(), "/etc/passwd").is_err());
        assert!(safe_join(dir.path(), "../../etc/passwd").is_err());
        assert!(safe_join(Path::new(""), "README.md").is_err());
    }

    #[test]
    fn read_file_returns_text_and_rejects_binary_and_oversize() {
        let dir = tempfile::tempdir().expect("temp dir");
        std::fs::write(dir.path().join("a.txt"), "hello").expect("write");
        let value = read_file(dir.path(), "a.txt").expect("read");
        assert_eq!(value["content"], "hello");

        std::fs::write(dir.path().join("a.bin"), [0u8, 159, 146, 150]).expect("write");
        assert!(read_file(dir.path(), "a.bin").is_err());

        std::fs::write(
            dir.path().join("big.txt"),
            "x".repeat(MAX_READ_BYTES as usize + 1),
        )
        .expect("write");
        assert!(read_file(dir.path(), "big.txt").is_err());
    }

    #[test]
    fn search_respects_globs() {
        let dir = tempfile::tempdir().expect("temp dir");
        std::fs::write(dir.path().join("a.ts"), "needle\n").expect("write");
        std::fs::write(dir.path().join("b.md"), "needle\n").expect("write");
        let only_ts =
            search_workspace(dir.path(), "needle", &["**/*.ts".into()], false).expect("search");
        let hits = only_ts["hits"].as_array().expect("hits");
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0]["path"], "a.ts");
    }

    #[test]
    fn search_caps_total_hits() {
        let dir = tempfile::tempdir().expect("temp dir");
        for index in 0..(MAX_SEARCH_HITS + 10) {
            std::fs::write(dir.path().join(format!("f{index}.txt")), "needle\n").expect("write");
        }
        let result = search_workspace(dir.path(), "needle", &[], false).expect("search");
        let hits = result["hits"].as_array().expect("hits");
        assert_eq!(hits.len(), MAX_SEARCH_HITS);
        assert_eq!(result["truncated"], true);
    }

    #[test]
    fn every_allowed_tool_is_described_exactly_once() {
        let descriptors = tool_descriptors();
        let listed: Vec<&str> = descriptors
            .as_array()
            .expect("array")
            .iter()
            .filter_map(|entry| entry["name"].as_str())
            .collect();
        assert_eq!(listed.len(), TOOL_NAMES.len());
        for name in TOOL_NAMES {
            assert!(listed.contains(&name), "{name} is missing");
        }
    }

    #[test]
    fn read_and_host_tables_partition_the_tool_list() {
        for name in TOOL_NAMES {
            let in_read = READ_TOOLS.contains(&name);
            let in_design = DESIGN_TOOLS.contains(&name);
            let in_host = HOST_TOOLS.contains(&name);
            assert!(
                in_read || in_design || in_host,
                "{name} is in no tool table"
            );
            let groups = [in_read, in_design, in_host]
                .iter()
                .filter(|present| **present)
                .count();
            assert_eq!(groups, 1, "{name} is in more than one table");
        }
    }

    #[test]
    fn mode_gated_tools_are_all_host_tools() {
        for name in MODE_GATED_TOOLS {
            assert!(HOST_TOOLS.contains(&name), "{name} is not a host tool");
        }
    }

    #[test]
    fn read_memory_returns_only_files_that_exist() {
        let dir = tempfile::tempdir().expect("temp dir");
        std::fs::write(dir.path().join("AGENTS.md"), "rules here").expect("write");
        let value = read_memory(dir.path(), None).expect("read");
        let files = value["files"].as_array().expect("files");
        assert_eq!(files.len(), 1);
        assert_eq!(files[0]["path"], "AGENTS.md");
        assert_eq!(files[0]["content"], "rules here");
        assert_eq!(files[0]["truncated"], false);
    }

    #[test]
    fn read_memory_reports_absence_instead_of_failing() {
        let dir = tempfile::tempdir().expect("temp dir");
        let value = read_memory(dir.path(), None).expect("read");
        assert_eq!(value["files"].as_array().expect("files").len(), 0);
        assert!(value["note"].is_string());
    }

    #[test]
    fn read_memory_reads_one_named_file() {
        let dir = tempfile::tempdir().expect("temp dir");
        std::fs::write(dir.path().join("AGENTS.md"), "a").expect("write");
        std::fs::write(dir.path().join("CLAUDE.md"), "b").expect("write");
        let value = read_memory(dir.path(), Some("CLAUDE.md")).expect("read");
        let files = value["files"].as_array().expect("files");
        assert_eq!(files.len(), 1);
        assert_eq!(files[0]["content"], "b");
    }

    #[test]
    fn read_memory_refuses_a_path_outside_the_convention() {
        let dir = tempfile::tempdir().expect("temp dir");
        assert!(read_memory(dir.path(), Some("../../etc/passwd")).is_err());
        assert!(read_memory(dir.path(), Some(".env")).is_err());
    }

    #[test]
    fn read_memory_tool_is_available_in_every_mode() {
        for mode in ["supervised", "accept-edits", "auto", "full-access"] {
            assert!(mode_allows("agni_read_memory", mode), "{mode}");
        }
    }

    #[test]
    fn tokens_are_unique_and_hex() {
        let first = random_token();
        let second = random_token();
        assert_eq!(first.len(), 48);
        assert!(first.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(first, second);
    }

    #[test]
    fn mode_can_be_updated_on_a_live_grant() {
        let dir = tempfile::tempdir().expect("temp dir");
        let grants = SessionGrants::default();
        grants
            .insert(
                "t".into(),
                Some(dir.path().to_path_buf()),
                "supervised".into(),
                0,
                String::new(),
            )
            .expect("insert");
        assert!(!mode_allows(
            "agni_open_file",
            &grants.get("t").expect("grant").mode
        ));

        assert!(grants.set_mode("t", "auto".into()).expect("set"));
        assert!(mode_allows(
            "agni_open_file",
            &grants.get("t").expect("grant").mode
        ));

        // Narrowing again must take effect, not just widen.
        assert!(grants.set_mode("t", "supervised".into()).expect("set"));
        assert!(!mode_allows(
            "agni_open_file",
            &grants.get("t").expect("grant").mode
        ));

        assert!(!grants.set_mode("gone", "auto".into()).expect("set"));
    }

    #[test]
    fn many_grants_coexist_without_leaking_roots() {
        let one = tempfile::tempdir().expect("temp dir");
        let two = tempfile::tempdir().expect("temp dir");
        let grants = SessionGrants::default();
        grants
            .insert(
                "token-a".into(),
                Some(one.path().to_path_buf()),
                "auto".into(),
                0,
                String::new(),
            )
            .expect("insert");
        grants
            .insert(
                "token-b".into(),
                Some(two.path().to_path_buf()),
                "supervised".into(),
                0,
                String::new(),
            )
            .expect("insert");

        let a = grants.get("token-a").expect("grant a");
        let b = grants.get("token-b").expect("grant b");
        assert_eq!(a.root.as_deref(), Some(one.path()));
        assert_eq!(b.root.as_deref(), Some(two.path()));
        assert_eq!(a.mode, "auto");
        assert_eq!(b.mode, "supervised");
    }

    #[test]
    fn granting_a_depth_is_kept_per_token() {
        let dir = tempfile::tempdir().expect("temp dir");
        let grants = SessionGrants::default();
        grants
            .insert(
                "main".into(),
                Some(dir.path().to_path_buf()),
                "auto".into(),
                0,
                String::new(),
            )
            .expect("insert");
        grants
            .insert(
                "child".into(),
                Some(dir.path().to_path_buf()),
                "auto".into(),
                1,
                String::new(),
            )
            .expect("insert");
        assert_eq!(grants.get("main").expect("grant").depth, 0);
        assert_eq!(grants.get("child").expect("grant").depth, 1);
    }

    #[test]
    fn spawning_needs_an_acting_mode() {
        assert!(!mode_allows("agni_spawn_thread", "supervised"));
        assert!(!mode_allows("agni_spawn_thread", "accept-edits"));
        assert!(mode_allows("agni_spawn_thread", "auto"));
        assert!(mode_allows("agni_spawn_thread", "full-access"));
    }

    #[test]
    fn releasing_a_grant_revokes_only_that_token() {
        let dir = tempfile::tempdir().expect("temp dir");
        let grants = SessionGrants::default();
        grants
            .insert(
                "keep".into(),
                Some(dir.path().to_path_buf()),
                "auto".into(),
                0,
                String::new(),
            )
            .expect("insert");
        grants
            .insert(
                "drop".into(),
                Some(dir.path().to_path_buf()),
                "auto".into(),
                0,
                String::new(),
            )
            .expect("insert");
        grants.remove("drop").expect("remove");
        assert!(grants.get("drop").is_none());
        assert!(grants.get("keep").is_some());
    }

    #[test]
    fn empty_and_unknown_tokens_are_refused() {
        let grants = SessionGrants::default();
        assert!(grants.get("").is_none());
        assert!(grants.get("never-issued").is_none());
    }
}
