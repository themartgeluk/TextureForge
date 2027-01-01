#[tauri::command]
fn app_info() -> &'static str { "TextureForge desktop runtime ready" }
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![app_info])
    .run(tauri::generate_context!())
    .expect("error while running TextureForge");
}