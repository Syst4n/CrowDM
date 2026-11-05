//! Always identify native Windows toasts as CrowDM, including portable builds.
use crate::state::AppState;
use std::path::PathBuf;
pub const APP_ID: &str = "io.github.syst4n.crowdm";
pub fn show(state: &AppState, title: impl Into<String>, body: impl Into<String>) {
    show_inner(state, title.into(), body.into(), None);
}

/// Clicking the toast reveals a completed file or opens a package directory.
pub fn show_in_folder(state: &AppState, title: impl Into<String>, body: impl Into<String>, path: PathBuf) {
    show_inner(state, title.into(), body.into(), Some(path));
}

fn show_inner(state: &AppState, title: String, body: String, path: Option<PathBuf>) {
    if std::env::var_os("CROWDM_TEST_INSTANCE").is_some() {
        return;
    }
    #[cfg(windows)]
    {
        let icon = state.data_dir.join("notification-icon.png");
        tauri::async_runtime::spawn_blocking(move || {
            let mut toast = tauri_winrt_notification::Toast::new(APP_ID).title(&title).text1(&body).icon(
                &icon,
                tauri_winrt_notification::IconCrop::Square,
                "CrowDM",
            );
            if let Some(path) = path {
                toast = toast.text2("Click to open file location").on_activated(move |_| {
                    let result = if path.is_dir() { crate::platform::open_path(&path) } else { crate::platform::reveal_path(&path) };
                    if let Err(error) = result {
                        tracing::warn!("Could not open notification file location: {error}");
                    }
                    Ok(())
                });
            }
            if toast.show().is_err() {
                tracing::warn!("Windows could not display the CrowDM notification");
            }
        });
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        use tauri_plugin_notification::NotificationExt;
        let _ = state.app.notification().builder().title(title).body(body).show();
    }
}
