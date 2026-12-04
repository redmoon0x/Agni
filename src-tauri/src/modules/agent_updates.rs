//! Read-only CLI update check: compare an installed agent's version with the
//! vendor's public release feed. Fixed feeds only; nothing is installed and no
//! authentication is used.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

const TIMEOUT: Duration = Duration::from_secs(12);
const MAX_AGENTS: usize = 50;
const MAX_BODY: usize = 512 * 1024;

#[derive(Deserialize)]
pub struct AgentVersion {
    pub id: String,
    pub version: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentUpdate {
    pub id: String,
    pub current: String,
    pub latest: Option<String>,
    pub update_available: bool,
    /// update, current, manual or error.
    pub status: String,
    pub message: Option<String>,
    pub url: Option<String>,
}

enum Feed {
    Plain(&'static str, &'static str),
    JsonTag(&'static str, &'static str, &'static str),
    JsonField(&'static str, &'static str, &'static str),
}

fn feed(agent: &str) -> Option<Feed> {
    Some(match agent {
        "claude" => Feed::Plain(
            "https://downloads.claude.ai/claude-code-releases/stable",
            "https://github.com/anthropics/claude-code/releases",
        ),
        "codex" => Feed::JsonTag(
            "https://releases.openai.com/codex/channels/latest",
            "tag_name",
            "https://github.com/openai/codex/releases",
        ),
        "opencode" => Feed::JsonTag(
            "https://api.github.com/repos/anomalyco/opencode/releases/latest",
            "tag_name",
            "https://github.com/anomalyco/opencode/releases",
        ),
        "kimi" => Feed::JsonField(
            "https://code.kimi.com/kimi-code/latest.json",
            "version",
            "https://github.com/MoonshotAI/kimi-code/releases",
        ),
        _ => return None,
    })
}

fn trim_version(value: &str, prefix: Option<&str>) -> String {
    let mut text = value.trim();
    if let Some(prefix) = prefix {
        text = text.strip_prefix(prefix).unwrap_or(text);
    }
    text.trim_start_matches('v').to_owned()
}

fn parts(version: &str) -> Vec<u64> {
    version
        .split(|character| matches!(character, '.' | '-' | '+' | '_'))
        .take(4)
        .filter_map(|part| part.parse::<u64>().ok())
        .collect()
}

/// A conservative numeric comparison: a longer numeric prefix wins, then the
/// first differing segment. Pre-release suffixes are ignored.
pub(crate) fn is_newer(latest: &str, current: &str) -> bool {
    let latest = parts(latest);
    let current = parts(current);
    if latest.is_empty() || current.is_empty() {
        return false;
    }
    for index in 0..latest.len().max(current.len()) {
        let left = latest.get(index).copied().unwrap_or(0);
        let right = current.get(index).copied().unwrap_or(0);
        if left != right {
            return left > right;
        }
    }
    false
}

fn latest_from(feed: &Feed, body: &str) -> Option<String> {
    match feed {
        Feed::Plain(_, _) => {
            let value = body.trim();
            (!value.is_empty() && value.len() <= 64).then(|| value.to_owned())
        }
        Feed::JsonTag(_, field, _) => {
            let value: Value = serde_json::from_str(body).ok()?;
            let text = value.get(*field)?.as_str()?;
            Some(trim_version(text, Some("rust-v")))
        }
        Feed::JsonField(_, field, _) => {
            let value: Value = serde_json::from_str(body).ok()?;
            let text = value.get(*field)?.as_str()?;
            Some(trim_version(text, None))
        }
    }
}

async fn check(
    client: &reqwest::Client,
    agent: AgentVersion,
) -> AgentUpdate {
    let Some(feed) = feed(&agent.id) else {
        return AgentUpdate {
            id: agent.id,
            current: agent.version,
            latest: None,
            update_available: false,
            status: "manual".into(),
            message: Some("No public update feed for this harness.".into()),
            url: None,
        };
    };
    let (url, page) = match &feed {
        Feed::Plain(url, page) => (*url, *page),
        Feed::JsonTag(url, _, page) => (*url, *page),
        Feed::JsonField(url, _, page) => (*url, *page),
    };
    let response = match client
        .get(url)
        .header("User-Agent", "agni-agent-update-check")
        .header("Accept", "application/json, text/plain")
        .send()
        .await
    {
        Ok(response) => response,
        Err(_) => {
            return AgentUpdate {
                id: agent.id,
                current: agent.version,
                latest: None,
                update_available: false,
                status: "error".into(),
                message: Some("The release feed could not be reached.".into()),
                url: Some(page.into()),
            };
        }
    };
    if !response.status().is_success() {
        return AgentUpdate {
            id: agent.id,
            current: agent.version,
            latest: None,
            update_available: false,
            status: "error".into(),
            message: Some(format!(
                "The release feed returned {}.",
                response.status().as_u16()
            )),
            url: Some(page.into()),
        };
    }
    let body = match response.text().await {
        Ok(body) if body.len() <= MAX_BODY => body,
        _ => {
            return AgentUpdate {
                id: agent.id,
                current: agent.version,
                latest: None,
                update_available: false,
                status: "error".into(),
                message: Some("The release feed reply could not be read.".into()),
                url: Some(page.into()),
            };
        }
    };
    let Some(latest) = latest_from(&feed, &body) else {
        return AgentUpdate {
            id: agent.id,
            current: agent.version,
            latest: None,
            update_available: false,
            status: "error".into(),
            message: Some("The release feed did not name a version.".into()),
            url: Some(page.into()),
        };
    };
    let update_available = is_newer(&latest, &agent.version);
    AgentUpdate {
        id: agent.id,
        current: agent.version,
        latest: Some(latest),
        update_available,
        status: if update_available { "update" } else { "current" }.into(),
        message: None,
        url: Some(page.into()),
    }
}

#[tauri::command]
pub async fn agent_updates_check(agents: Vec<AgentVersion>) -> Vec<AgentUpdate> {
    let client = match reqwest::Client::builder()
        .timeout(TIMEOUT)
        .redirect(reqwest::redirect::Policy::limited(3))
        .build()
    {
        Ok(client) => client,
        Err(_) => return Vec::new(),
    };
    let agents = agents.into_iter().take(MAX_AGENTS).collect::<Vec<_>>();
    futures_util::future::join_all(agents.into_iter().map(|agent| check(&client, agent))).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn versions_compare_numerically() {
        assert!(is_newer("1.2.3", "1.2.2"));
        assert!(is_newer("1.10.0", "1.9.9"));
        assert!(!is_newer("1.2.3", "1.2.3"));
        assert!(!is_newer("1.2.3", "1.2.4"));
        assert!(!is_newer("", "1.0.0"));
    }

    #[test]
    fn feeds_read_plain_tag_and_field() {
        let plain = latest_from(&Feed::Plain("u", "p"), "  2.1.0 \n").unwrap();
        assert_eq!(plain, "2.1.0");
        let tag = latest_from(
            &Feed::JsonTag("u", "tag_name", "p"),
            &json!({ "tag_name": "rust-v0.154.0" }).to_string(),
        )
        .unwrap();
        assert_eq!(tag, "0.154.0");
        let field = latest_from(
            &Feed::JsonField("u", "version", "p"),
            &json!({ "version": "v2.0.2" }).to_string(),
        )
        .unwrap();
        assert_eq!(field, "2.0.2");
    }

    #[test]
    fn only_known_agents_have_feeds() {
        assert!(feed("claude").is_some());
        assert!(feed("opencode").is_some());
        assert!(feed("commandcode").is_none());
        assert!(feed("omp").is_none());
    }
}
