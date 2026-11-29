//! Read-only access to what the harnesses already recorded.
//!
//! Agni does not keep its own transcript. Each harness writes its own history and
//! this module reads it where it lies, so there is one copy on disk and it can
//! never drift.
//!
//! Formats on this machine, verified against real files:
//! - Pi / OMP: `~/.pi|.omp/agent/sessions/<encoded cwd>/<ts>_<id>.jsonl`, records
//!   `{type:"session"|"model_change"|"message", id, parentId, timestamp, message}`;
//!   content blocks are `text` | `thinking` | `toolCall` (`name`, `arguments`).
//! - Claude Code: `~/.claude/projects/<slug>/<id>.jsonl`, records
//!   `{type, uuid, parentUuid, sessionId, cwd, message, timestamp}`; blocks are
//!   `text` | `thinking` | `tool_use` (`name`, `input`) | `tool_result`.
//! - CommandCode: `~/.commandcode/projects/<slug>/<id>.jsonl`, one record per
//!   message, `{id, sessionId, parentId, role, content[], timestamp}`; blocks are
//!   `text` | `reasoning` | `tool-call` | `tool-result`.
//! - Hermes: SQLite `state.db`, tables `sessions` and `messages`, opened read-only.
//!
//! Every path here is a read. Nothing in this module writes to a harness store.

use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::Value;

/// How much of a JSONL file listing reads to recover cwd, title and time.
const HEAD_BYTES: u64 = 8 * 1024;
/// A single transcript is capped so a 26 MB session cannot stall the UI.
const MAX_TRANSCRIPT_BYTES: u64 = 8 * 1024 * 1024;
const MAX_MESSAGES: usize = 4000;
const MAX_TEXT: usize = 32 * 1024;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredSession {
    /// Stable id the reader can reopen: the file path, or `hermes:<id>`.
    pub id: String,
    pub harness: String,
    pub title: String,
    pub cwd: Option<String>,
    /// Milliseconds since the epoch, 0 when unknown.
    pub updated_at: i64,
    pub message_count: usize,
    pub size_bytes: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredMessage {
    pub role: String,
    pub text: String,
    pub reasoning: Option<String>,
    pub tools: Vec<StoredTool>,
    pub at: i64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredTool {
    /// Provider id, used to attach the matching result to this call.
    pub id: Option<String>,
    pub name: String,
    pub input: Option<String>,
    pub output: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredTranscript {
    pub id: String,
    pub harness: String,
    pub title: String,
    pub cwd: Option<String>,
    pub messages: Vec<StoredMessage>,
    /// True when the file was longer than the read cap.
    pub truncated: bool,
}

fn home() -> Result<PathBuf, String> {
    dirs::home_dir().ok_or_else(|| "Home directory unavailable".to_string())
}

fn local_app_data() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
}

/// Read at most `HEAD_BYTES` from the front of a file as text.
fn read_head(path: &Path) -> String {
    let Ok(file) = std::fs::File::open(path) else {
        return String::new();
    };
    let mut buffer = Vec::new();
    let mut limited = file.take(HEAD_BYTES);
    let _ = limited.read_to_end(&mut buffer);
    String::from_utf8_lossy(&buffer).into_owned()
}

fn file_mtime_ms(path: &Path) -> i64 {
    std::fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

fn iso_to_ms(value: &str) -> i64 {
    chrono::DateTime::parse_from_rfc3339(value)
        .map(|time| time.timestamp_millis())
        .unwrap_or(0)
}

fn seconds_to_ms(value: f64) -> i64 {
    if value.is_finite() && value > 0.0 {
        (value * 1000.0) as i64
    } else {
        0
    }
}

fn truncate(value: &str) -> String {
    if value.len() <= MAX_TEXT {
        value.to_string()
    } else {
        let mut end = MAX_TEXT;
        while end > 0 && !value.is_char_boundary(end) {
            end -= 1;
        }
        format!("{}\n[truncated]", &value[..end])
    }
}

/// `~/.pi/agent/sessions/--D--Agni--` encodes `D:\Agni`: the first segment is the
/// drive, the rest are directories.
fn decode_pi_dir(name: &str) -> Option<String> {
    let inner = name.strip_prefix("--")?.strip_suffix("--")?;
    if inner.is_empty() {
        return None;
    }
    let mut segments = inner.split("--");
    let drive = segments.next().filter(|segment| !segment.is_empty())?;
    let mut path = format!("{drive}:");
    for segment in segments {
        if !segment.is_empty() {
            path.push('\\');
            path.push_str(segment);
        }
    }
    Some(path)
}

fn slug_title(path: &Path) -> String {
    path.file_stem()
        .map(|stem| stem.to_string_lossy().to_string())
        .unwrap_or_else(|| "Session".to_string())
}

/// First user text in a JSONL session, used as a fallback title.
fn first_user_text(path: &Path, harness: &str) -> String {
    let Ok(file) = std::fs::File::open(path) else {
        return String::new();
    };
    let reader = BufReader::new(file);
    for line in reader.lines().take(200).map_while(Result::ok) {
        let Ok(value) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let is_user = if is_pi_family_record(&value) {
            value
                .get("message")
                .and_then(|message| message.get("role"))
                .and_then(Value::as_str)
                == Some("user")
        } else if harness == "claude" {
            value.get("type").and_then(Value::as_str) == Some("user")
        } else {
            value.get("role").and_then(Value::as_str) == Some("user")
        };
        if !is_user {
            continue;
        }
        let text = message_text(harness, &value);
        let trimmed = text.trim();
        if !trimmed.is_empty() {
            let flat: String = trimmed.split_whitespace().collect::<Vec<_>>().join(" ");
            return if flat.chars().count() > 90 {
                flat.chars().take(90).collect::<String>() + "…"
            } else {
                flat
            };
        }
    }
    String::new()
}

fn jsonl_files(root: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                stack.push(path);
            } else if path.extension().is_some_and(|ext| ext == "jsonl")
                && !path
                    .file_name()
                    .map(|name| name.to_string_lossy().contains(".checkpoints."))
                    .unwrap_or(false)
            {
                files.push(path);
            }
        }
    }
    files
}

/// Session headers for the Pi-family files (`pi`, `omp`, `commandcode`) and for
/// Claude. cwd comes from the first `cwd` field, falling back to the Pi folder
/// name when a file has no session header.
fn pi_sessions(root: &Path, harness: &str, out: &mut Vec<StoredSession>) {
    for path in jsonl_files(root) {
        let head = read_head(&path);
        let cwd = head
            .lines()
            .take(4)
            .filter_map(|line| serde_json::from_str::<Value>(line).ok())
            .find_map(|value| {
                if value.get("type").and_then(Value::as_str) == Some("session") {
                    value.get("cwd").and_then(Value::as_str).map(str::to_string)
                } else {
                    None
                }
            })
            .or_else(|| {
                path.parent()
                    .and_then(|parent| parent.file_name())
                    .and_then(|name| decode_pi_dir(&name.to_string_lossy()))
            });
        let started = head
            .lines()
            .filter_map(|line| serde_json::from_str::<Value>(line).ok())
            .find_map(|value| {
                value
                    .get("timestamp")
                    .and_then(Value::as_str)
                    .map(iso_to_ms)
            });
        let title = first_user_text(&path, "pi");
        out.push(StoredSession {
            id: path.to_string_lossy().to_string(),
            harness: harness.to_string(),
            title: if title.is_empty() {
                slug_title(&path)
            } else {
                title
            },
            cwd,
            updated_at: started.unwrap_or_else(|| file_mtime_ms(&path)),
            message_count: approximate_message_count(&path),
            size_bytes: std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0),
        });
    }
}

fn per_record_sessions(root: &Path, harness: &str, out: &mut Vec<StoredSession>) {
    for path in jsonl_files(root) {
        let head = read_head(&path);
        let first = head
            .lines()
            .find_map(|line| serde_json::from_str::<Value>(line).ok());
        let cwd = first.as_ref().and_then(|value| {
            ["cwd", "workingDirectory", "directory"]
                .iter()
                .find_map(|key| value.get(*key).and_then(Value::as_str))
                .map(str::to_string)
        });
        let started = first.as_ref().and_then(|value| {
            value
                .get("timestamp")
                .and_then(Value::as_str)
                .map(iso_to_ms)
        });
        let title = first_user_text(&path, harness);
        out.push(StoredSession {
            id: path.to_string_lossy().to_string(),
            harness: harness.to_string(),
            title: if title.is_empty() {
                slug_title(&path)
            } else {
                title
            },
            cwd,
            updated_at: started.unwrap_or_else(|| file_mtime_ms(&path)),
            message_count: approximate_message_count(&path),
            size_bytes: std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0),
        });
    }
}

/// A cheap line count, so the list can say how big a session is without parsing
/// it. Counting lines is the one thing that costs the same as reading the file,
/// so it is only done for files under a couple of megabytes.
fn approximate_message_count(path: &Path) -> usize {
    let Ok(metadata) = std::fs::metadata(path) else {
        return 0;
    };
    if metadata.len() > 4 * 1024 * 1024 {
        return 0;
    }
    let Ok(file) = std::fs::File::open(path) else {
        return 0;
    };
    BufReader::new(file)
        .lines()
        .map_while(Result::ok)
        .filter(|line| line.contains("\"message\"") || line.contains("\"role\""))
        .count()
}

fn hermes_sessions(out: &mut Vec<StoredSession>) {
    let Some(db_path) = hermes_db() else {
        return;
    };
    let Ok(connection) = rusqlite::Connection::open_with_flags(
        &db_path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_URI,
    ) else {
        return;
    };
    let _ = connection.busy_timeout(Duration::from_millis(1500));
    let Ok(mut statement) = connection.prepare(
        "SELECT id, COALESCE(title, ''), cwd, started_at, COALESCE(message_count, 0), COALESCE(archived, 0), COALESCE(hidden, 0) \
         FROM sessions ORDER BY started_at DESC LIMIT 500",
    ) else {
        return;
    };
    let rows = statement.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, Option<String>>(2)?,
            row.get::<_, f64>(3)?,
            row.get::<_, i64>(4)?,
            row.get::<_, i64>(5)?,
            row.get::<_, i64>(6)?,
        ))
    });
    let Ok(rows) = rows else { return };
    for row in rows.flatten() {
        let (id, title, cwd, started_at, count, archived, hidden) = row;
        if archived != 0 || hidden != 0 {
            continue;
        }
        out.push(StoredSession {
            id: format!("hermes:{id}"),
            harness: "hermes".to_string(),
            title: if title.trim().is_empty() {
                format!("Hermes {id}")
            } else {
                title
            },
            cwd,
            updated_at: seconds_to_ms(started_at),
            message_count: count.max(0) as usize,
            size_bytes: 0,
        });
    }
}

fn hermes_db() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(local) = local_app_data() {
        candidates.push(local.join("hermes").join("state.db"));
    }
    if let Ok(home) = home() {
        candidates.push(home.join(".hermes").join("state.db"));
    }
    candidates.into_iter().find(|path| path.is_file())
}

/// Every session any installed harness recorded, newest first.
#[tauri::command]
pub fn harness_sessions() -> Result<Vec<StoredSession>, String> {
    let home = home()?;
    let mut sessions = Vec::new();
    pi_sessions(
        &home.join(".pi").join("agent").join("sessions"),
        "pi",
        &mut sessions,
    );
    pi_sessions(
        &home.join(".omp").join("agent").join("sessions"),
        "omp",
        &mut sessions,
    );
    per_record_sessions(
        &home.join(".claude").join("projects"),
        "claude",
        &mut sessions,
    );
    // CommandCode writes the same event-sourced records as Pi now, so it shares
    // the header reader. Older flat-record files are handled by the fallback in
    // `first_user_text` and the parser.
    pi_sessions(
        &home.join(".commandcode").join("projects"),
        "commandcode",
        &mut sessions,
    );
    hermes_sessions(&mut sessions);
    sessions.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(sessions)
}

/// Flatten one message record into displayable text for `harness`.
/// Pi, OMP and current CommandCode all write the same event-sourced JSONL:
/// `{"type":"session"|"message"|..., "message": {role, content}}`.
///
/// Detecting by shape rather than by harness name is deliberate. CommandCode
/// used to write a flat `{role, content}` record and now writes this one, and
/// these formats keep converging, so a name list would silently parse zero
/// messages for whichever harness moved next. The old flat shape is still
/// accepted as a fallback so historical files remain readable.
fn is_pi_family_record(value: &Value) -> bool {
    value
        .get("type")
        .and_then(Value::as_str)
        .is_some_and(|kind| kind == "message")
        && value.get("message").is_some()
}

/// Whether this record belongs to the Pi-family format at all, so cwd and
/// headers are read from the same shape.
fn is_pi_family(harness: &str, value: &Value) -> bool {
    is_pi_family_record(value)
        || matches!(harness, "pi" | "omp" | "commandcode")
            && value.get("type").and_then(Value::as_str).is_some()
            && value.get("message").is_some()
}

fn message_text(harness: &str, value: &Value) -> String {
    let content = if is_pi_family(harness, value) || harness == "claude" {
        value
            .get("message")
            .and_then(|message| message.get("content"))
            .cloned()
    } else {
        value.get("content").cloned()
    };
    let Some(content) = content else {
        return String::new();
    };
    match content {
        Value::String(text) => text,
        Value::Array(blocks) => blocks
            .iter()
            .filter(|block| block.get("type").and_then(Value::as_str) == Some("text"))
            .filter_map(|block| block.get("text").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    }
}

fn reasoning_text(harness: &str, value: &Value) -> Option<String> {
    // Pi and CommandCode put reasoning in a content block; Claude and Hermes use
    // a field. Check the block first so a newer shape wins over a stale field.
    let block_reasoning = |blocks: &[Value], kinds: &[&str]| {
        blocks
            .iter()
            .filter(|block| {
                block
                    .get("type")
                    .and_then(Value::as_str)
                    .is_some_and(|kind| kinds.contains(&kind))
            })
            .filter_map(|block| block.get("text").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("\n")
    };
    let nested = if is_pi_family(harness, value) {
        value
            .get("message")
            .and_then(|message| message.get("content"))
            .and_then(Value::as_array)
            .map(|blocks| block_reasoning(blocks, &["thinking"]))
    } else if harness == "claude" {
        value
            .get("message")
            .and_then(|message| message.get("content"))
            .and_then(Value::as_array)
            .map(|blocks| block_reasoning(blocks, &["thinking"]))
    } else {
        value
            .get("content")
            .and_then(Value::as_array)
            .map(|blocks| block_reasoning(blocks, &["reasoning"]))
    };
    if let Some(text) = nested.filter(|text| !text.trim().is_empty()) {
        return Some(text);
    }
    value
        .get("reasoning")
        .or_else(|| value.get("reasoning_content"))
        .and_then(Value::as_str)
        .filter(|text| !text.trim().is_empty())
        .map(str::to_string)
}

fn tool_from_block(value: &Value, block: &Value) -> Option<StoredTool> {
    let kind = block.get("type").and_then(Value::as_str)?;
    let (name, raw_input, id) = if kind == "toolCall" {
        (
            block.get("name").and_then(Value::as_str),
            block.get("arguments"),
            block.get("id").and_then(Value::as_str),
        )
    } else {
        match kind {
            "tool_use" => (
                block.get("name").and_then(Value::as_str),
                block.get("input"),
                block.get("id").and_then(Value::as_str),
            ),
            "tool-call" => (
                block.get("toolName").and_then(Value::as_str),
                block.get("input"),
                block
                    .get("toolCallId")
                    .or_else(|| block.get("call_id"))
                    .and_then(Value::as_str),
            ),
            _ => return None,
        }
    };
    let _ = value;
    let name = name?;
    Some(StoredTool {
        id: id.map(str::to_string),
        name: name.to_string(),
        input: raw_input.map(|value| truncate(&value.to_string())),
        output: None,
    })
}

/// Attach a tool result to the call it belongs to: by id when the harness gives
/// one, otherwise the most recent call that still has no output.
fn attach_tool_output(messages: &mut [StoredMessage], id: Option<&str>, body: &str) -> bool {
    // Walk by index so the two passes never hold two mutable borrows at once.
    let mut chosen: Option<(usize, usize)> = None;
    if let Some(wanted) = id {
        'outer: for message_index in (0..messages.len()).rev() {
            for tool_index in (0..messages[message_index].tools.len()).rev() {
                if messages[message_index].tools[tool_index].id.as_deref() == Some(wanted) {
                    chosen = Some((message_index, tool_index));
                    break 'outer;
                }
            }
        }
    }
    if chosen.is_none() {
        'outer: for message_index in (0..messages.len()).rev() {
            for tool_index in (0..messages[message_index].tools.len()).rev() {
                if messages[message_index].tools[tool_index].output.is_none() {
                    chosen = Some((message_index, tool_index));
                    break 'outer;
                }
            }
        }
    }
    match chosen {
        Some((message_index, tool_index)) => {
            messages[message_index].tools[tool_index].output = Some(truncate(body));
            true
        }
        None => false,
    }
}

/// Parse one JSONL transcript into messages. Shared by every file-based harness.
fn parse_jsonl(path: &Path, harness: &str) -> Result<StoredTranscript, String> {
    let meta = std::fs::metadata(path).map_err(|e| format!("cannot read session: {e}"))?;
    let oversized = meta.len() > MAX_TRANSCRIPT_BYTES;
    let file = std::fs::File::open(path).map_err(|e| format!("cannot read session: {e}"))?;
    // Big sessions are read from the start and cut off rather than refused: a
    // 11 MB OMP session still has thousands of useful early messages.
    let reader: Box<dyn Read> = if oversized {
        Box::new(file.take(MAX_TRANSCRIPT_BYTES))
    } else {
        Box::new(file)
    };
    let mut messages: Vec<StoredMessage> = Vec::new();
    let mut cwd: Option<String> = None;
    let mut title = String::new();

    for line in BufReader::new(reader).lines().map_while(Result::ok) {
        if messages.len() >= MAX_MESSAGES {
            break;
        }
        let Ok(value) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if cwd.is_none() {
            cwd = ["cwd", "workingDirectory"]
                .iter()
                .find_map(|key| value.get(*key).and_then(Value::as_str))
                .map(str::to_string);
        }
        let role = if is_pi_family_record(&value) {
            value
                .get("message")
                .and_then(|message| message.get("role"))
                .and_then(Value::as_str)
        } else if harness == "claude" {
            value
                .get("type")
                .and_then(Value::as_str)
                .filter(|kind| *kind == "user" || *kind == "assistant")
        } else {
            value.get("role").and_then(Value::as_str)
        };
        let Some(role) = role else { continue };
        // Sidechain (subagent) records belong to a different conversation.
        if value.get("isSidechain").and_then(Value::as_bool) == Some(true) {
            continue;
        }
        let text = message_text(harness, &value);
        let blocks = if is_pi_family_record(&value) || harness == "claude" {
            value
                .get("message")
                .and_then(|message| message.get("content"))
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default()
        } else {
            value
                .get("content")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default()
        };
        let tools: Vec<StoredTool> = blocks
            .iter()
            .filter_map(|block| tool_from_block(&value, block))
            .collect();

        // Tool results arrive as their own message on Claude and CommandCode, and
        // Claude sends them on a `user` record, so match on the block rather than
        // the role. Attach each result to the tool call that produced it.
        let results: Vec<(Option<String>, String)> = blocks
            .iter()
            .filter(|block| block.get("type").and_then(Value::as_str) == Some("tool_result"))
            .map(|block| {
                let id = block
                    .get("tool_use_id")
                    .and_then(Value::as_str)
                    .map(str::to_string);
                let body = block
                    .get("content")
                    .map(|content| match content {
                        Value::String(text) => text.clone(),
                        other => other.to_string(),
                    })
                    .or_else(|| {
                        block
                            .get("text")
                            .and_then(Value::as_str)
                            .map(str::to_string)
                    })
                    .unwrap_or_default();
                (id, body)
            })
            .collect();
        if !results.is_empty() && text.trim().is_empty() && tools.is_empty() {
            for (id, body) in results {
                attach_tool_output(&mut messages, id.as_deref(), &body);
            }
            continue;
        }

        if role == "tool" {
            let output = value
                .get("content")
                .and_then(Value::as_array)
                .map(|blocks| {
                    blocks
                        .iter()
                        .filter_map(|block| {
                            block
                                .get("output")
                                .and_then(|output| output.get("value"))
                                .and_then(Value::as_str)
                                .or_else(|| block.get("content").and_then(Value::as_str))
                                .or_else(|| block.get("text").and_then(Value::as_str))
                        })
                        .collect::<Vec<_>>()
                        .join("\n")
                })
                .unwrap_or_default();
            if !attach_tool_output(&mut messages, None, &output) {
                // A result with no matching call still deserves to be visible.
                messages.push(StoredMessage {
                    role: "tool".into(),
                    text: truncate(&output),
                    reasoning: None,
                    tools: Vec::new(),
                    at: 0,
                });
            }
            continue;
        }
        if text.trim().is_empty() && tools.is_empty() {
            continue;
        }
        let at = value
            .get("timestamp")
            .and_then(|stamp| {
                stamp
                    .as_str()
                    .map(iso_to_ms)
                    .or_else(|| stamp.as_f64().map(seconds_to_ms))
            })
            .unwrap_or(0);
        if title.is_empty() && role == "user" {
            let flat: String = text.split_whitespace().collect::<Vec<_>>().join(" ");
            title = if flat.chars().count() > 90 {
                flat.chars().take(90).collect::<String>() + "…"
            } else {
                flat
            };
        }
        messages.push(StoredMessage {
            role: role.to_string(),
            text: truncate(&text),
            reasoning: reasoning_text(harness, &value).map(|text| truncate(&text)),
            tools,
            at,
        });
    }

    let harness = harness.to_string();
    Ok(StoredTranscript {
        id: path.to_string_lossy().to_string(),
        harness,
        title: if title.is_empty() {
            slug_title(path)
        } else {
            title
        },
        cwd,
        truncated: oversized || messages.len() >= MAX_MESSAGES,
        messages,
    })
}

fn parse_hermes(id: &str) -> Result<StoredTranscript, String> {
    let db_path = hermes_db().ok_or("Hermes state.db was not found")?;
    let connection = rusqlite::Connection::open_with_flags(
        &db_path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_URI,
    )
    .map_err(|e| format!("cannot open the Hermes database: {e}"))?;
    let _ = connection.busy_timeout(Duration::from_millis(1500));

    let (title, cwd): (String, Option<String>) = connection
        .query_row(
            "SELECT COALESCE(title, ''), cwd FROM sessions WHERE id = ?1",
            [id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|e| format!("cannot read the Hermes session: {e}"))?;

    let mut statement = connection
        .prepare(
            "SELECT role, COALESCE(content, ''), tool_calls, tool_name, reasoning, \
                    COALESCE(active, 1), COALESCE(compacted, 0), timestamp, tool_call_id \
             FROM messages WHERE session_id = ?1 ORDER BY id LIMIT ?2",
        )
        .map_err(|e| format!("cannot read the Hermes messages: {e}"))?;
    let rows = statement
        .query_map(rusqlite::params![id, MAX_MESSAGES as i64], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, Option<String>>(4)?,
                row.get::<_, i64>(5)?,
                row.get::<_, i64>(6)?,
                row.get::<_, f64>(7)?,
                row.get::<_, Option<String>>(8)?,
            ))
        })
        .map_err(|e| format!("cannot read the Hermes messages: {e}"))?;

    let mut messages: Vec<StoredMessage> = Vec::new();
    for row in rows.flatten() {
        let (role, content, tool_calls, tool_name, reasoning, active, compacted, at, tool_call_id) =
            row;
        // Inactive and compacted rows were replaced by a summary the agent keeps;
        // showing them would double the transcript.
        if role == "session_meta" || (active == 0 && compacted == 0) {
            continue;
        }
        let mut tools = Vec::new();
        if let Some(raw) = tool_calls.as_deref() {
            if let Ok(Value::Array(entries)) = serde_json::from_str::<Value>(raw) {
                for entry in entries {
                    let function = entry.get("function");
                    let name = function
                        .and_then(|f| f.get("name"))
                        .and_then(Value::as_str)
                        .unwrap_or("tool");
                    tools.push(StoredTool {
                        id: entry
                            .get("id")
                            .or_else(|| entry.get("call_id"))
                            .and_then(Value::as_str)
                            .map(str::to_string),
                        name: name.to_string(),
                        input: function
                            .and_then(|f| f.get("arguments"))
                            .map(|args| truncate(&args.to_string())),
                        output: None,
                    });
                }
            }
        }
        if role == "tool" {
            let output = content.clone();
            if !attach_tool_output(&mut messages, tool_call_id.as_deref(), &output) {
                messages.push(StoredMessage {
                    role: "tool".into(),
                    text: truncate(&content),
                    reasoning: None,
                    tools: vec![StoredTool {
                        id: tool_call_id,
                        name: tool_name.unwrap_or_else(|| "tool".into()),
                        input: None,
                        output: None,
                    }],
                    at: seconds_to_ms(at),
                });
            }
            continue;
        }
        if content.trim().is_empty() && tools.is_empty() {
            continue;
        }
        messages.push(StoredMessage {
            role,
            text: truncate(&content),
            reasoning: reasoning.filter(|value| !value.trim().is_empty()),
            tools,
            at: seconds_to_ms(at),
        });
    }

    Ok(StoredTranscript {
        id: format!("hermes:{id}"),
        harness: "hermes".to_string(),
        title: if title.trim().is_empty() {
            format!("Hermes {id}")
        } else {
            title
        },
        cwd,
        messages,
        truncated: false,
    })
}

/// Open one recorded session. `id` is a JSONL path or `hermes:<session id>`.
#[tauri::command]
pub fn harness_transcript(id: String) -> Result<StoredTranscript, String> {
    if let Some(session) = id.strip_prefix("hermes:") {
        return parse_hermes(session);
    }
    let path = PathBuf::from(&id);
    if !path.is_file() {
        return Err("That session file no longer exists.".into());
    }
    let harness = if id.contains(".pi") || id.contains(".omp") {
        if id.contains(".omp") {
            "omp"
        } else {
            "pi"
        }
    } else if id.contains(".claude") {
        "claude"
    } else if id.contains("commandcode") {
        "commandcode"
    } else {
        return Err("Unrecognized session file.".into());
    };
    let transcript = parse_jsonl(&path, harness)?;
    Ok(transcript)
}

#[allow(dead_code)]
fn _touch(time: SystemTime) -> i64 {
    time.duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_pi_directory_names() {
        assert_eq!(decode_pi_dir("--D--Agni--").as_deref(), Some("D:\\Agni"));
        assert_eq!(
            decode_pi_dir("--C--Users--Dev--").as_deref(),
            Some("C:\\Users\\Dev")
        );
        assert!(decode_pi_dir("not-encoded").is_none());
        assert!(decode_pi_dir("----").is_none());
    }

    #[test]
    fn parses_pi_transcript() {
        let dir = tempfile::tempdir().expect("temp dir");
        let path = dir.path().join("s.jsonl");
        std::fs::write(
            &path,
            concat!(
                r#"{"type":"session","id":"x","timestamp":"2026-01-01T00:00:00Z","cwd":"D:\\proj"}"#,
                "\n",
                r#"{"type":"message","id":"1","timestamp":"2026-01-01T00:00:01Z","message":{"role":"user","content":[{"type":"text","text":"fix the bug"}]}}"#,
                "\n",
                r#"{"type":"message","id":"2","timestamp":"2026-01-01T00:00:02Z","message":{"role":"assistant","content":[{"type":"thinking","text":"thinking hard"},{"type":"text","text":"done"},{"type":"toolCall","id":"c1","name":"read","arguments":{"path":"a.ts"}}]}}"#,
                "\n",
                r#"{"type":"model_change","provider":"x","modelId":"y"}"#,
                "\n"
            ),
        )
        .expect("write");

        let transcript = parse_jsonl(&path, "pi").expect("parse");
        assert_eq!(transcript.cwd.as_deref(), Some("D:\\proj"));
        assert_eq!(transcript.title, "fix the bug");
        assert_eq!(transcript.messages.len(), 2);
        assert_eq!(transcript.messages[1].text, "done");
        assert_eq!(
            transcript.messages[1].reasoning.as_deref(),
            Some("thinking hard")
        );
        assert_eq!(transcript.messages[1].tools.len(), 1);
        assert_eq!(transcript.messages[1].tools[0].name, "read");
    }

    #[test]
    fn parses_claude_transcript_and_attaches_tool_results() {
        let dir = tempfile::tempdir().expect("temp dir");
        let path = dir.path().join("c.jsonl");
        std::fs::write(
            &path,
            concat!(
                r#"{"type":"user","uuid":"1","cwd":"D:\\p","timestamp":"2026-01-01T00:00:00Z","message":{"role":"user","content":[{"type":"text","text":"hello"}]}}"#,
                "\n",
                r#"{"type":"assistant","uuid":"2","timestamp":"2026-01-01T00:00:01Z","message":{"role":"assistant","content":[{"type":"tool_use","id":"t1","name":"Glob","input":{"pattern":"*.ts"}}]}}"#,
                "\n",
                r#"{"type":"user","uuid":"3","timestamp":"2026-01-01T00:00:02Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t1","content":"a.ts"}]}}"#,
                "\n"
            ),
        )
        .expect("write");

        let transcript = parse_jsonl(&path, "claude").expect("parse");
        assert_eq!(transcript.cwd.as_deref(), Some("D:\\p"));
        assert_eq!(transcript.messages[0].text, "hello");
        let with_tool = transcript
            .messages
            .iter()
            .find(|message| !message.tools.is_empty())
            .expect("tool message");
        assert_eq!(with_tool.tools[0].name, "Glob");
        assert_eq!(with_tool.tools[0].output.as_deref(), Some("a.ts"));
    }

    #[test]
    fn skips_sidechain_records() {
        let dir = tempfile::tempdir().expect("temp dir");
        let path = dir.path().join("c.jsonl");
        std::fs::write(
            &path,
            concat!(
                r#"{"type":"user","isSidechain":true,"message":{"role":"user","content":[{"type":"text","text":"subagent"}]}}"#,
                "\n",
                r#"{"type":"user","message":{"role":"user","content":[{"type":"text","text":"real"}]}}"#,
                "\n"
            ),
        )
        .expect("write");
        let transcript = parse_jsonl(&path, "claude").expect("parse");
        assert_eq!(transcript.messages.len(), 1);
        assert_eq!(transcript.messages[0].text, "real");
    }

    #[test]
    fn parses_commandcode_records() {
        let dir = tempfile::tempdir().expect("temp dir");
        let path = dir.path().join("cc.jsonl");
        std::fs::write(
            &path,
            concat!(
                r#"{"id":"a","role":"user","timestamp":"2026-01-01T00:00:00Z","content":[{"type":"text","text":"do it"}]}"#,
                "\n",
                r#"{"id":"b","role":"assistant","timestamp":"2026-01-01T00:00:01Z","content":[{"type":"reasoning","text":"plan"},{"type":"text","text":"ok"},{"type":"tool-call","toolCallId":"x","toolName":"read_file","input":{"path":"a"}}]}"#,
                "\n"
            ),
        )
        .expect("write");
        let transcript = parse_jsonl(&path, "commandcode").expect("parse");
        assert_eq!(transcript.title, "do it");
        assert_eq!(transcript.messages.len(), 2);
        assert_eq!(transcript.messages[1].reasoning.as_deref(), Some("plan"));
        assert_eq!(transcript.messages[1].tools[0].name, "read_file");
    }

    #[test]
    fn long_text_is_truncated_not_dropped() {
        let long = "x".repeat(MAX_TEXT + 100);
        let result = truncate(&long);
        assert!(result.ends_with("[truncated]"));
        assert!(result.len() <= MAX_TEXT + 16);
        assert_eq!(truncate("short"), "short");
    }

    #[test]
    fn parses_omp_records_as_the_pi_family() {
        // OMP is a Pi fork and writes the identical record shape. Regression for
        // matching on the harness name only, which dropped every OMP message.
        let dir = tempfile::tempdir().expect("temp dir");
        let path = dir.path().join("s.jsonl");
        std::fs::write(
            &path,
            concat!(
                r#"{"type":"title","v":1,"title":""}"#,
                "\n",
                r#"{"type":"session","version":3,"id":"x","timestamp":"2026-01-01T00:00:00Z","cwd":"D:\\omp"}"#,
                "\n",
                r#"{"type":"model_change","id":"m","model":"openrouter/x"}"#,
                "\n",
                r#"{"type":"message","id":"1","timestamp":"2026-01-01T00:00:01Z","message":{"role":"user","content":[{"type":"text","text":"build the thing"}]}}"#,
                "\n",
                r#"{"type":"message","id":"2","timestamp":"2026-01-01T00:00:02Z","message":{"role":"assistant","content":[{"type":"thinking","text":"plan it"},{"type":"text","text":"on it"},{"type":"toolCall","id":"c","name":"bash","arguments":{"cmd":"ls"}}]}}"#,
                "\n"
            ),
        )
        .expect("write");

        let transcript = parse_jsonl(&path, "omp").expect("parse");
        assert_eq!(transcript.cwd.as_deref(), Some("D:\\omp"));
        assert_eq!(transcript.title, "build the thing");
        assert_eq!(transcript.messages.len(), 2);
        assert_eq!(transcript.messages[1].text, "on it");
        assert_eq!(transcript.messages[1].reasoning.as_deref(), Some("plan it"));
        assert_eq!(transcript.messages[1].tools[0].name, "bash");
    }

    #[test]
    fn oversized_transcripts_are_truncated_not_refused() {
        let dir = tempfile::tempdir().expect("temp dir");
        let path = dir.path().join("big.jsonl");
        let mut body = String::from(
            r#"{"type":"message","message":{"role":"user","content":[{"type":"text","text":"keep me"}]}}"#,
        );
        body.push('\n');
        // Pad past the cap with valid records so the parse still has content.
        let filler = r#"{"type":"message","message":{"role":"assistant","content":[{"type":"text","text":"filler"}]}}"#;
        while body.len() as u64 <= MAX_TRANSCRIPT_BYTES + 1024 {
            body.push_str(filler);
            body.push('\n');
        }
        std::fs::write(&path, &body).expect("write");

        let transcript = parse_jsonl(&path, "pi").expect("parse");
        assert!(
            transcript.truncated,
            "oversized sessions must report truncation"
        );
        assert!(!transcript.messages.is_empty());
    }

    #[test]
    #[ignore = "reads the real harness stores on this machine"]
    fn reads_real_stores_on_this_machine() {
        let sessions = harness_sessions().expect("list");
        let mut by_harness: std::collections::BTreeMap<&str, usize> =
            std::collections::BTreeMap::new();
        for session in &sessions {
            *by_harness.entry(session.harness.as_str()).or_default() += 1;
        }
        println!("sessions per harness: {by_harness:?}");
        for (harness, count) in &by_harness {
            assert!(*count > 0, "{harness} produced no sessions");
        }

        // Open the newest session with content per harness and require real
        // messages. Newest-overall can be an empty probe session, which proves
        // nothing, so prefer the newest one that reports messages.
        for harness in by_harness.keys() {
            let session = sessions
                .iter()
                .find(|entry| entry.harness == *harness && entry.message_count > 0)
                .or_else(|| sessions.iter().find(|entry| entry.harness == *harness))
                .expect("session");
            let transcript = harness_transcript(session.id.clone()).expect("open");
            println!(
                "{}: {} messages, cwd={:?}, title={:?}",
                harness,
                transcript.messages.len(),
                transcript.cwd,
                transcript.title.chars().take(48).collect::<String>()
            );
            assert!(
                !transcript.messages.is_empty(),
                "{harness} parsed zero messages for {:?}",
                session.id
            );
        }
    }

    #[test]
    fn rejects_unknown_transcript_ids() {
        assert!(harness_transcript("/nowhere/file.jsonl".into()).is_err());
    }
}
