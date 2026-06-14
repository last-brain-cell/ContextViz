//! ContextViz desktop shell.
//!
//! The real UI is the React SPA served by the Python backend. This shell:
//!   1. spawns the bundled backend binary as a sidecar,
//!   2. reads the `PORT=<n>` line it prints to stdout,
//!   3. waits for `/api/health` to come up,
//!   4. navigates the window from the bootstrap spinner to the backend URL,
//!   5. tears the sidecar down when the window closes.

use std::sync::Mutex;
use std::time::Duration;

use tauri::{Manager, RunEvent, WindowEvent};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

/// Holds the running sidecar so we can kill it on exit.
struct Backend(Mutex<Option<CommandChild>>);

fn wait_and_navigate(app: tauri::AppHandle, port: u16) {
    let base = format!("http://127.0.0.1:{port}");
    let health = format!("{base}/api/health");

    // One-file extraction + uvicorn boot can take a couple of seconds; poll.
    let mut ready = false;
    for _ in 0..100 {
        let ok = ureq::get(&health)
            .timeout(Duration::from_millis(800))
            .call()
            .is_ok();
        if ok {
            ready = true;
            break;
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    if !ready {
        eprintln!("contextviz: backend did not become healthy at {health}");
        return;
    }

    if let Ok(url) = base.parse() {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.navigate(url);
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Backend(Mutex::new(None)))
        .setup(|app| {
            let sidecar = app.shell().sidecar("contextviz-backend")?;
            let (mut rx, child) = sidecar
                .args(["--print-port", "--no-browser", "--watch-stdin"])
                .spawn()?;

            app.state::<Backend>().0.lock().unwrap().replace(child);

            let handle = app.handle().clone();
            // Drain sidecar events; kick off navigation once we learn the port.
            tauri::async_runtime::spawn(async move {
                let mut launched = false;
                while let Some(event) = rx.recv().await {
                    match event {
                        CommandEvent::Stdout(line) if !launched => {
                            let text = String::from_utf8_lossy(&line);
                            if let Some(p) = text.trim().strip_prefix("PORT=") {
                                if let Ok(port) = p.trim().parse::<u16>() {
                                    launched = true;
                                    let h = handle.clone();
                                    std::thread::spawn(move || wait_and_navigate(h, port));
                                }
                            }
                        }
                        CommandEvent::Terminated(_) => break,
                        _ => {}
                    }
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::Destroyed = event {
                kill_backend(window.app_handle());
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building ContextViz")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                kill_backend(app);
            }
        });
}

fn kill_backend(app: &tauri::AppHandle) {
    if let Some(child) = app.state::<Backend>().0.lock().unwrap().take() {
        let _ = child.kill();
    }
}
