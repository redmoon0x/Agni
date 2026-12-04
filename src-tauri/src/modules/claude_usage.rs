//! Claude Code subscription usage. Reads Claude Code's own saved login
//! (never writes it, never returns the token) and asks the fixed OAuth usage
//! endpoint for the current 5-hour and weekly windows. Windows and reset times
//! only; the token stays in this process.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    path::PathBuf,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use crate::modules::acp::{resolve_env, validate_managed_env, AcpEnvVar};

const USAGE_URL: &str = "https://api.anthropic.com/api/oauth/usage";
const CREDENTIALS_LIMIT: u64 = 256 * 1024;
const BODY_LIMIT: usize = 1024 * 1024;
const TOKEN_LIMIT: usize = 16 * 1024;
const TIMEOUT: Duration = Duration::from_secs(20);
const PROFILE_SCOPE: &str = "user:profile";

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeUsageWindow {
    pub label: String,
    /// 0 to 100, never a fraction.
    pub used_percent: f64,
    pub resets_at: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeUsage {
    /// ready, signedOut, expired, unavailable, rateLimited or error.
    pub status: String,
    pub message: Option<String>,
    pub plan: Option<String>,
    pub windows: Vec<ClaudeUsageWindow>,
    pub checked_at: u64,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn empty(status: &str, message: &str) -> ClaudeUsage {
    ClaudeUsage {
        status: status.into(),
        message: Some(message.into()),
        plan: None,
        windows: Vec::new(),
        checked_at: now_ms(),
    }
}

fn plan_name(value: &str) -> Option<String> {
    Some(
        match value {
            "free" => "Free",
            "plus" => "Plus",
            "pro" => "Pro",
            "max" => "Max",
            "team" => "Team",
            "business" => "Business",
            "enterprise" => "Enterprise",
            "edu" => "Edu",
            "go" => "Go",
            _ => return None,
        }
        .into(),
    )
}

fn percentage(value: &Value) -> Option<f64> {
    value
        .as_f64()
        .filter(|number| number.is_finite())
        .map(|number| number.clamp(0.0, 100.0))
}

fn reset_string(value: &Value) -> Option<String> {
    value
        .as_str()
        .filter(|text| {
            text.len() >= 20
                && text.len() <= 40
                && text.as_bytes().get(4) == Some(&b'-')
                && text.chars().all(|character| {
                    character.is_ascii_digit()
                        || matches!(character, '-' | ':' | '.' | 'T' | 'Z' | '+')
                })
        })
        .map(str::to_owned)
}

fn text_field(value: &Value, max: usize) -> Option<String> {
    value.as_str().map(|text| {
        text.chars()
            .filter(|character| !character.is_control())
            .take(max)
            .collect::<String>()
            .trim()
            .to_owned()
    })
}

/// The windows Claude reports. A window the service omitted is left out.
pub(crate) fn windows_from_json(value: &Value) -> Vec<ClaudeUsageWindow> {
    let mut windows: Vec<ClaudeUsageWindow> = Vec::new();
    let mut add = |label: String, used: Option<f64>, resets: &Value| {
        if let Some(used) = used.filter(|_| !windows.iter().any(|window| window.label == label)) {
            windows.push(ClaudeUsageWindow {
                label,
                used_percent: used,
                resets_at: reset_string(resets),
            });
        }
    };
    for (key, label) in [
        ("five_hour", "5 hours"),
        ("seven_day", "Weekly"),
        ("seven_day_opus", "Weekly · Opus"),
        ("seven_day_sonnet", "Weekly · Sonnet"),
        ("seven_day_oauth_apps", "Weekly · OAuth apps"),
    ] {
        add(
            label.into(),
            percentage(&value[key]["utilization"]),
            &value[key]["resets_at"],
        );
    }
    for window in value["limits"].as_array().into_iter().flatten().take(16) {
        if window["is_active"] == false {
            continue;
        }
        let label = match window["kind"].as_str() {
            Some("weekly_all") => "Weekly".to_owned(),
            Some("five_hour") => "5 hours".to_owned(),
            Some("weekly_scoped") => match text_field(&window["scope"]["model"]["display_name"], 64) {
                Some(model) => format!("Weekly · {model}"),
                None => continue,
            },
            _ => continue,
        };
        add(label, percentage(&window["percent"]), &window["resets_at"]);
    }
    if value["extra_usage"]["is_enabled"] == true {
        add(
            "Extra usage budget".into(),
            percentage(&value["extra_usage"]["utilization"]),
            &Value::Null,
        );
    }
    windows.sort_by_key(|window| match window.label.as_str() {
        "5 hours" => 0,
        "Weekly" => 1,
        _ => 2,
    });
    windows
}

#[derive(Deserialize)]
struct CredentialFile {
    #[serde(rename = "claudeAiOauth")]
    oauth: Option<OAuth>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct OAuth {
    access_token: Option<String>,
    expires_at: Option<f64>,
    scopes: Option<Vec<String>>,
    subscription_type: Option<String>,
}

struct Login {
    access_token: String,
    plan: Option<String>,
}

fn parse_login(raw: &[u8], now: u64) -> Result<Login, String> {
    let file: CredentialFile =
        serde_json::from_slice(raw).map_err(|_| "The Claude login file is not valid JSON.".to_string())?;
    let Some(oauth) = file.oauth else {
        return Err("No Claude Code login was found for this setup.".into());
    };
    let Some(access_token) = oauth.access_token.filter(|token| {
        !token.is_empty() && token.len() <= TOKEN_LIMIT && token.bytes().all(|byte| byte.is_ascii_graphic())
    }) else {
        return Err("The Claude login has no usable token. Sign in with Claude Code.".into());
    };
    if oauth
        .scopes
        .as_ref()
        .is_some_and(|scopes| !scopes.iter().any(|scope| scope == PROFILE_SCOPE))
    {
        return Err("This Claude login cannot read subscription usage. Sign in with Claude Code (/login).".into());
    }
    if oauth
        .expires_at
        .filter(|expiry| expiry.is_finite() && *expiry >= 0.0)
        .is_some_and(|expiry| expiry as u64 <= now.saturating_add(10_000))
    {
        return Err("The Claude login has expired. Open Claude Code to refresh it.".into());
    }
    Ok(Login {
        access_token,
        plan: oauth.subscription_type.as_deref().and_then(plan_name),
    })
}

fn config_dir(env: &[(String, String)]) -> Option<PathBuf> {
    env.iter()
        .find(|(name, _)| name == "CLAUDE_CONFIG_DIR")
        .map(|(_, value)| PathBuf::from(value))
        .or_else(|| dirs::home_dir().map(|home| home.join(".claude")))
}

fn read_credentials(path: &PathBuf) -> Result<Vec<u8>, String> {
    let meta = std::fs::metadata(path)
        .map_err(|_| "No Claude Code login was found for this setup. Sign in with Claude Code.".to_string())?;
    if !meta.is_file() || meta.len() > CREDENTIALS_LIMIT {
        return Err("The Claude login file is not readable.".into());
    }
    std::fs::read(path).map_err(|_| "The Claude login file could not be read.".to_string())
}

#[tauri::command]
pub async fn claude_usage(env: Option<Vec<AcpEnvVar>>) -> Result<ClaudeUsage, String> {
    let env = env.unwrap_or_default();
    validate_managed_env(&env)?;
    let values = resolve_env(&env)?;
    let Some(dir) = config_dir(&values) else {
        return Ok(empty(
            "unavailable",
            "Claude Code's home folder was not found.",
        ));
    };
    let raw = match read_credentials(&dir.join(".credentials.json")) {
        Ok(raw) => raw,
        Err(message) => {
            let status = if message.contains("not found") {
                "signedOut"
            } else {
                "unavailable"
            };
            return Ok(empty(status, &message));
        }
    };
    let login = match parse_login(&raw, now_ms()) {
        Ok(login) => login,
        Err(message) => {
            let status = if message.contains("expired") {
                "expired"
            } else if message.contains("no usable token") || message.contains("not found") {
                "signedOut"
            } else {
                "unavailable"
            };
            return Ok(empty(status, &message));
        }
    };
    let client = reqwest::Client::builder()
        .timeout(TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .get(USAGE_URL)
        .bearer_auth(&login.access_token)
        .header("anthropic-beta", "oauth-2025-04-20")
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|_| "Claude's usage service could not be reached.".to_string())?;
    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        return Ok(empty(
            "signedOut",
            "Claude no longer accepts the saved login. Sign in with Claude Code again.",
        ));
    }
    if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
        return Ok(empty(
            "rateLimited",
            "Claude's usage service is rate limited. Try again shortly.",
        ));
    }
    if !status.is_success() {
        return Ok(empty(
            "error",
            &format!("Claude's usage service returned {}.", status.as_u16()),
        ));
    }
    let body = response
        .text()
        .await
        .map_err(|_| "Claude's usage reply could not be read.".to_string())?;
    if body.len() > BODY_LIMIT {
        return Ok(empty("error", "Claude's usage reply was too large."));
    }
    let value: Value =
        serde_json::from_str(&body).map_err(|_| "Claude's usage reply was not valid JSON.".to_string())?;
    let windows = windows_from_json(&value);
    if windows.is_empty() {
        return Ok(empty(
            "unavailable",
            "Claude did not report subscription usage limits. API-key setups do not have them.",
        ));
    }
    Ok(ClaudeUsage {
        status: "ready".into(),
        message: None,
        plan: login.plan,
        windows,
        checked_at: now_ms(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn windows_follow_the_reported_order_and_clamp() {
        let value = json!({
            "five_hour": { "utilization": 12.5, "resets_at": "2026-01-01T15:00:00.000Z" },
            "seven_day": { "utilization": 140.0, "resets_at": "2026-01-03T10:00:00.000Z" },
            "seven_day_opus": { "utilization": 4.0 }
        });
        let windows = windows_from_json(&value);
        assert_eq!(windows[0].label, "5 hours");
        assert_eq!(windows[0].used_percent, 12.5);
        assert_eq!(windows[1].label, "Weekly");
        assert_eq!(windows[1].used_percent, 100.0);
        assert_eq!(windows[2].label, "Weekly · Opus");
    }

    #[test]
    fn an_empty_reply_has_no_windows() {
        assert!(windows_from_json(&json!({})).is_empty());
    }

    #[test]
    fn a_login_needs_a_token_and_the_profile_scope() {
        let now = 1_800_000_000_000;
        let raw = br#"{"claudeAiOauth":{"accessToken":"token","expiresAt":1800000000000,"scopes":["user:profile"],"subscriptionType":"max"}}"#;
        let login = parse_login(raw, now - 1_000_000).unwrap();
        assert_eq!(login.plan.as_deref(), Some("Max"));

        let no_scope = br#"{"claudeAiOauth":{"accessToken":"token","scopes":["user:inference"]}}"#;
        assert!(parse_login(no_scope, now).is_err());
        assert!(parse_login(br#"{"claudeAiOauth":{}}"#, now).is_err());
    }

    #[test]
    fn an_expired_login_is_rejected() {
        let raw = br#"{"claudeAiOauth":{"accessToken":"token","expiresAt":1000,"scopes":["user:profile"]}}"#;
        assert!(parse_login(raw, 2_000).is_err());
    }
}
