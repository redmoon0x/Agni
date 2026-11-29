use std::time::Duration;

const PROBE_TIMEOUT: Duration = Duration::from_millis(1200);

/// A short reachability probe before Agni opens a preview tab. Any HTTP
/// response counts as up; only a transport failure is reported as down.
#[tauri::command]
pub async fn preview_probe(url: String) -> bool {
    let trimmed = url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return false;
    }
    if trimmed.len() > 2_048 {
        return false;
    }
    let Ok(client) = reqwest::Client::builder().timeout(PROBE_TIMEOUT).build() else {
        return false;
    };
    client.get(trimmed).send().await.is_ok()
}
