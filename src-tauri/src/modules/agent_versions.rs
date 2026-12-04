//! Read-only installed-version probe for the built-in CLIs. Runs each known
//! program with `--version`, bounded and without a shell; unknown programs are
//! never executed.
use serde::Serialize;
use std::process::Stdio;
use std::time::Duration;

const TIMEOUT: Duration = Duration::from_secs(6);
const MAX_PROGRAMS: usize = 12;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentVersionInfo {
    pub id: String,
    pub version: String,
}

fn program_for(id: &str) -> Option<&'static str> {
    Some(match id {
        "claude" => "claude",
        "opencode" => "opencode",
        "kilo" => "kilo",
        "commandcode" => "commandcode",
        "hermes" => "hermes",
        "omp" => "omp",
        "cline" => "cline",
        "cursor" => "cursor-agent",
        "devin" => "devin",
        "github-copilot" => "copilot",
        "deepseek" => "dsh",
        "grok" => "grok",
        _ => return None,
    })
}

/// The first version-looking token: digits and dots, at least two dots.
pub(crate) fn parse_version(text: &str) -> Option<String> {
    for token in text.split_whitespace() {
        let cleaned = token.trim_matches(|character: char| {
            !character.is_ascii_alphanumeric() && character != '.'
        });
        let cleaned = cleaned.trim_start_matches('v');
        let dots = cleaned.chars().filter(|character| *character == '.').count();
        if dots >= 2
            && cleaned.chars().any(|character| character.is_ascii_digit())
            && cleaned.len() <= 32
        {
            return Some(cleaned.to_owned());
        }
    }
    None
}

async fn version(id: &str) -> AgentVersionInfo {
    let Some(program) = program_for(id) else {
        return AgentVersionInfo {
            id: id.into(),
            version: String::new(),
        };
    };
    let path = crate::modules::acp::local_program_for(id, program);
    let mut command = tokio::process::Command::new(path);
    command
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let output = match tokio::time::timeout(TIMEOUT, command.output()).await {
        Ok(Ok(output)) => output,
        _ => {
            return AgentVersionInfo {
                id: id.into(),
                version: String::new(),
            };
        }
    };
    let text = format!(
        "{} {}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    AgentVersionInfo {
        id: id.into(),
        version: parse_version(&text).unwrap_or_default(),
    }
}

#[tauri::command]
pub async fn agent_versions(agents: Vec<String>) -> Vec<AgentVersionInfo> {
    let agents = agents.into_iter().take(MAX_PROGRAMS).collect::<Vec<_>>();
    futures_util::future::join_all(agents.iter().map(|id| version(id))).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_common_version_lines() {
        assert_eq!(parse_version("2.1.0 (Claude Code)").as_deref(), Some("2.1.0"));
        assert_eq!(parse_version("opencode 0.4.2").as_deref(), Some("0.4.2"));
        assert_eq!(parse_version("v1.2.3\n").as_deref(), Some("1.2.3"));
        assert_eq!(parse_version("no version here"), None);
    }

    #[test]
    fn only_known_programs_are_run() {
        assert!(program_for("claude").is_some());
        assert!(program_for("omp").is_some());
        assert!(program_for("bash").is_none());
    }
}
