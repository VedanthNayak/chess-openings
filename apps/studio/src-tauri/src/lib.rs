use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_fs::FsExt;

/// Files the system asked us to open, waiting for the window to collect them.
#[derive(Default)]
struct OpenedFiles(Mutex<Vec<String>>);

/// Hands over the waiting files. Called when the window loads and after each `files-opened` event.
#[tauri::command]
fn take_opened_files(opened: State<OpenedFiles>) -> Vec<String> {
    std::mem::take(&mut *opened.0.lock().unwrap())
}

/// Creates `Documents/Opening Studio` and lets the window use it, so a new user has nothing to choose.
#[tauri::command]
fn default_library(app: AppHandle) -> Result<String, String> {
    let documents = app
        .path()
        .document_dir()
        .or_else(|_| app.path().home_dir())
        .map_err(|error| error.to_string())?;
    let folder = documents.join("Opening Studio");
    std::fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
    app.fs_scope()
        .allow_directory(&folder, true)
        .map_err(|error| error.to_string())?;
    Ok(folder.to_string_lossy().into_owned())
}

fn is_copen(path: &Path) -> bool {
    path.extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("copen"))
        && path.is_file()
}

/// Paths from a command line. Relative ones are resolved against the folder it was run in.
fn copen_arguments(arguments: impl IntoIterator<Item = String>, folder: &Path) -> Vec<PathBuf> {
    arguments
        .into_iter()
        .skip(1)
        .map(|argument| folder.join(argument))
        .filter(|path| is_copen(path))
        .collect()
}

/// Queues files for the window and lets it read and write exactly those files.
fn open_files(app: &AppHandle, paths: Vec<PathBuf>) {
    if paths.is_empty() {
        return;
    }
    let scope = app.fs_scope();
    let mut waiting = Vec::new();
    for path in paths {
        if scope.allow_file(&path).is_ok() {
            waiting.push(path.to_string_lossy().into_owned());
        }
    }
    app.state::<OpenedFiles>().0.lock().unwrap().extend(waiting);
    let _ = app.emit("files-opened", ());
}

fn focus_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Must come first: a second launch passes its files to the running window and exits.
        .plugin(tauri_plugin_single_instance::init(|app, arguments, folder| {
            open_files(app, copen_arguments(arguments, Path::new(&folder)));
            focus_window(app);
        }))
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(OpenedFiles::default())
        .invoke_handler(tauri::generate_handler![take_opened_files, default_library])
        .setup(|app| {
            let folder = std::env::current_dir().unwrap_or_default();
            open_files(app.handle(), copen_arguments(std::env::args(), &folder));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Opening Studio could not start")
        .run(|_app, _event| {
            // macOS sends opened files as an event instead of on the command line.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                let paths = urls
                    .iter()
                    .filter_map(|url| url.to_file_path().ok())
                    .filter(|path| is_copen(path))
                    .collect();
                open_files(_app, paths);
                focus_window(_app);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_only_existing_copen_files_from_arguments() {
        let folder = std::env::temp_dir().join(format!("copen-args-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        for name in ["a.copen", "B.COPEN", "c.pgn"] {
            std::fs::write(folder.join(name), b"x").unwrap();
        }
        let arguments = ["studio", "a.copen", "B.COPEN", "c.pgn", "missing.copen", "--flag"];
        let found = copen_arguments(arguments.map(String::from), &folder);
        assert_eq!(found, [folder.join("a.copen"), folder.join("B.COPEN")]);
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
