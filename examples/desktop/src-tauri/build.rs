fn main() {
    // The site can call these and nothing else, see `capabilities/site.json`
    let commands = &[
        "notify",
        "mark_unread",
        "show_muted",
        "autostart",
        "set_autostart",
        "store_list",
        "store_load_prefix",
        "store_load",
        "store_save",
        "store_swap",
        "store_remove_prefix",
    ];
    let manifest = tauri_build::AppManifest::new().commands(commands);
    let attributes = tauri_build::Attributes::new().app_manifest(manifest);
    tauri_build::try_build(attributes).expect("could not build");
}
