fn main() {
    // Naming the commands turns each of them into a permission
    // (`allow-set-fullscreen`...), which is what lets the hosted editor, a
    // remote page, be given two of them and nothing else. See `grant_server`.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "get_config",
            "set_server_url",
            "set_fullscreen",
            "open_external",
        ]),
    ))
    .expect("failed to run tauri-build");
}
