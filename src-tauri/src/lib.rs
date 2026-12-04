pub mod modules;

use modules::{
    acp, acp_registry, acp_terminal, agent, agent_updates, agent_versions, bridge, claude_usage, format,
    fs, git, github,
    harness_history, http,
    memory, pets, pi, pick_folder, preview, profile_lock, profile_probe, profile_storage, pty,
    secrets, shell, usage, workspace,
};
use std::sync::Mutex;
use tauri::{Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};
#[cfg(target_os = "macos")]
use tauri::{PhysicalPosition, WindowEvent};
use tauri_plugin_window_state::StateFlags;

/// Drained on first read so HMR / re-mounts can't replay the launch dir.
#[derive(Default)]
struct LaunchDir(Mutex<Option<String>>);

#[tauri::command]
fn get_launch_dir(state: State<'_, LaunchDir>) -> Option<String> {
    state.0.lock().expect("LaunchDir mutex poisoned").take()
}

fn parse_launch_dir() -> Option<String> {
    for arg in std::env::args().skip(1) {
        if arg.starts_with('-') {
            continue;
        }
        let Ok(canon) = std::fs::canonicalize(&arg) else {
            continue;
        };
        if !canon.is_dir() {
            continue;
        }
        return Some(crate::modules::fs::to_canon(&canon));
    }
    None
}

#[tauri::command]
async fn open_settings_window(app: tauri::AppHandle, tab: Option<String>) -> Result<(), String> {
    let url_path = match tab.as_deref() {
        Some(t) if !t.is_empty() => format!("settings.html?tab={}", t),
        _ => "settings.html".to_string(),
    };

    if let Some(window) = app.get_webview_window("settings") {
        let _ = window.set_always_on_top(true);
        let _ = window.show();
        let _ = window.set_focus();
        if let Some(t) = tab.as_deref().filter(|s| !s.is_empty()) {
            let _ = window.emit("agni:settings-tab", t);
        }
        return Ok(());
    }

    let builder = WebviewWindowBuilder::new(&app, "settings", WebviewUrl::App(url_path.into()))
        .title("Settings")
        .inner_size(900.0, 700.0)
        .min_inner_size(820.0, 620.0)
        .resizable(true)
        .visible(false)
        .always_on_top(true);

    #[cfg(not(target_os = "macos"))]
    let builder = if let Some(main) = app.get_webview_window("main") {
        builder.parent(&main).map_err(|e| e.to_string())?
    } else {
        builder
    };

    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);

    #[cfg(any(target_os = "linux", target_os = "windows"))]
    let builder = builder.decorations(false).transparent(true);

    let window = builder.build().map_err(|e| e.to_string())?;

    #[cfg(target_os = "linux")]
    {
        let _ = window.set_decorations(false);
    }

    #[cfg(target_os = "macos")]
    if let Some(main) = app.get_webview_window("main") {
        if let (Ok(main_pos), Ok(main_size), Ok(settings_size)) = (
            main.outer_position(),
            main.outer_size(),
            window.outer_size(),
        ) {
            let x = main_pos.x
                + ((main_size.width as i32).saturating_sub(settings_size.width as i32)) / 2;
            let y = main_pos.y
                + ((main_size.height as i32).saturating_sub(settings_size.height as i32)) / 2;
            let _ = window.set_position(PhysicalPosition::new(x, y));
        } else {
            let _ = window.center();
        }
    }

    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
async fn pet_overlay_show(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("pet") {
        window.show().map_err(|error| error.to_string())?;
        window
            .set_always_on_top(true)
            .map_err(|error| error.to_string())?;
        return Ok(());
    }

    let builder = WebviewWindowBuilder::new(&app, "pet", WebviewUrl::App("pet.html".into()))
        .title("Agni Pet")
        .inner_size(116.0, 128.0)
        .min_inner_size(116.0, 128.0)
        .max_inner_size(116.0, 128.0)
        .resizable(false)
        .decorations(false)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false);

    #[cfg(any(target_os = "linux", target_os = "windows"))]
    let builder = builder.transparent(true);

    let window = builder.build().map_err(|error| error.to_string())?;
    window.center().map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
async fn pet_overlay_hide(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("pet") {
        window.close().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn window_minimize(window: tauri::WebviewWindow) -> Result<(), String> {
    window.minimize().map_err(|error| error.to_string())
}

#[tauri::command]
async fn window_toggle_maximize(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.is_maximized().map_err(|error| error.to_string())? {
        window.unmaximize().map_err(|error| error.to_string())
    } else {
        window.maximize().map_err(|error| error.to_string())
    }
}

#[tauri::command]
async fn window_close(window: tauri::WebviewWindow) -> Result<(), String> {
    window.close().map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let cli_dir = parse_launch_dir();
    workspace::init_launch_cwd(cli_dir.as_deref());

    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(StateFlags::all() & !StateFlags::VISIBLE)
                .build(),
        )
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(tauri_plugin_log::log::LevelFilter::Info)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .setup(|_app| {
            #[cfg(target_os = "macos")]
            if let Some(main) = _app.get_webview_window("main") {
                let handle = _app.handle().clone();
                main.on_window_event(move |event| {
                    if matches!(
                        event,
                        WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed
                    ) {
                        if let Some(settings) = handle.get_webview_window("settings") {
                            let _ = settings.close();
                        }
                    }
                });
            }
            Ok(())
        })
        .manage(pty::PtyState::default())
        .manage(pi::PiState::default())
        .manage(acp::AcpState::default())
        .manage(acp_terminal::AcpTerminalState::default())
        .manage(bridge::BridgeState::default())
        .manage(format::FormatState::default())
        .manage(fs::watch::FsWatchState::default())
        .manage({
            let registry = workspace::WorkspaceRegistry::default();
            workspace::bootstrap_registry(&registry);
            if let Some(ref launch_dir) = cli_dir {
                let _ = registry.authorize(launch_dir);
            }
            registry
        })
        .manage(LaunchDir(Mutex::new(cli_dir)))
        .invoke_handler(tauri::generate_handler![
            pty::pty_open,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_close,
            pty::pty_close_all,
            pi::pi_start,
            pi::pi_send,
            pi::pi_stop,
            pi::pi_close_all,
            pi::pi_list_sessions,
            acp::acp_start,
            acp::acp_omp_mcp_config,
            acp::acp_send,
            acp::acp_stop,
            acp::acp_close_all,
            acp::acp_sessions,
            acp::acp_registry_list,
            acp::acp_agents,
            preview::preview_probe,
            acp::acp_skill_inventory,
            acp::acp_start_managed,
            acp::acp_start_custom,
            acp_registry::acp_registry_install,
            acp_registry::acp_registry_uninstall,
            acp_registry::acp_registry_installed,
            secrets::secret_set,
            secrets::secret_delete,
            secrets::secret_has,
            secrets::secret_get,
            claude_usage::claude_usage,
            agent_updates::agent_updates_check,
            agent_versions::agent_versions,
            secrets::env_var_present,
            profile_lock::profile_acquire,
            profile_lock::profile_release,
            profile_lock::profile_locks,
            profile_probe::profile_account_probe,
            profile_storage::ensure_profile_storage,
            acp_terminal::acp_terminal_create,
            acp_terminal::acp_terminal_output,
            acp_terminal::acp_terminal_wait_for_exit,
            acp_terminal::acp_terminal_kill,
            acp_terminal::acp_terminal_release,
            acp_terminal::acp_terminal_close_all,
            bridge::bridge_start,
            bridge::bridge_stop,
            bridge::bridge_grant_session,
            bridge::bridge_release_session,
            bridge::bridge_set_mode,
            bridge::agni_tool_reply,
            harness_history::harness_sessions,
            harness_history::harness_transcript,
            memory::workspace_memory,
            pets::pets_list,
            pets::pets_sprite,
            pets::pets_import,
            pets::pets_install_catalog,
            pets::pets_remove,
            window_minimize,
            window_toggle_maximize,
            window_close,
            pty::pty_has_foreground_process,
            fs::tree::list_subdirs,
            fs::tree::fs_read_dir,
            fs::tree::fs_folder_context,
            fs::file::fs_read_file,
            fs::file::fs_read_file_base64,
            fs::file::fs_write_file,
            fs::file::fs_save_clipboard_image,
            fs::file::fs_stat,
            fs::file::fs_canonicalize,
            fs::mutate::fs_create_file,
            fs::mutate::fs_create_dir,
            fs::mutate::fs_rename,
            fs::mutate::fs_delete,
            fs::watch::fs_watch_add,
            fs::watch::fs_watch_remove,
            fs::search::fs_search,
            fs::search::fs_list_files,
            fs::grep::fs_grep,
            fs::grep::fs_glob,
            fs::replace::fs_replace,
            http::http_request,
            git::commands::git_resolve_repo,
            git::commands::git_panel_snapshot,
            git::commands::git_status,
            git::commands::git_branches,
            git::commands::git_checkout_branch,
            git::commands::git_create_branch,
            git::commands::git_delete_merged_branches,
            git::commands::git_diff,
            git::commands::git_diff_content,
            git::commands::git_stage,
            git::commands::git_unstage,
            git::commands::git_discard,
            git::commands::git_commit,
            git::commands::git_fetch,
            git::commands::git_pull,
            git::commands::git_push,
            git::commands::git_log,
            git::commands::git_show_commit,
            git::commands::git_commit_files,
            git::commands::git_commit_file_diff,
            git::commands::git_remote_url,
            git::commands::worktree_create,
            git::commands::worktree_status,
            git::commands::worktree_remove,
            git::commands::worktree_prune,
            github::github_available,
            github::github_pr_status,
            github::github_pr_create,
            shell::shell_run_command,
            shell::run_stdin_command,
            format::format_text,
            workspace::wsl_list_distros,
            workspace::wsl_default_distro,
            workspace::wsl_home,
            workspace::workspace_authorize,
            workspace::workspace_forget,
            workspace::workspace_current_dir,
            agent::agent_enable_claude_hooks,
            agent::agent_claude_hooks_status,
            agent::agents_installed,
            agent::home_dir,
            usage::usage_local_report,
            pick_folder::pick_folder,
            pick_folder::pick_file,
            get_launch_dir,
            open_settings_window,
            pet_overlay_show,
            pet_overlay_hide,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
