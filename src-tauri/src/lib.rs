use serde::Serialize;
use std::{env, path::PathBuf};

#[derive(Serialize)]
struct EditionStatus { available: bool, detail: String }
#[derive(Serialize)]
struct MinecraftStatus { java: EditionStatus, bedrock: EditionStatus }

#[tauri::command]
fn app_info() -> &'static str { "TextureForge desktop runtime ready" }

#[tauri::command]
fn detect_minecraft_installations() -> MinecraftStatus {
  let appdata = env::var_os("APPDATA").map(PathBuf::from);
  let local = env::var_os("LOCALAPPDATA").map(PathBuf::from);
  let mut java_paths: Vec<PathBuf> = Vec::new();
  if let Some(p) = appdata.as_ref() { java_paths.push(p.join(".minecraft").join("versions")); }
  if let Some(p) = local.as_ref() { java_paths.push(p.join("Packages").join("Microsoft.4297127D64EC6_8wekyb3d8bbwe").join("LocalCache").join("Roaming").join(".minecraft").join("versions")); }
  let java_found = java_paths.iter().find(|p| p.is_dir() && std::fs::read_dir(p).map(|mut x| x.next().is_some()).unwrap_or(false));
  let java = if let Some(path) = java_found { EditionStatus { available: true, detail: format!("Game versions found in {}", path.display()) } } else { EditionStatus { available: false, detail: "No Java game versions found in the default launcher folder".into() } };

  let mut bedrock_paths: Vec<PathBuf> = Vec::new();
  if let Some(p) = local.as_ref() {
    for package in ["Microsoft.MinecraftUWP_8wekyb3d8bbwe", "Microsoft.MinecraftWindows_8wekyb3d8bbwe", "Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe"] {
      bedrock_paths.push(p.join("Packages").join(package));
    }
  }
  if let Some(p) = env::var_os("ProgramFiles").map(PathBuf::from) {
    bedrock_paths.push(p.join("WindowsApps").join("Microsoft.MinecraftUWP_")); 
  }
  let bedrock_found = bedrock_paths.iter().find(|p| p.is_dir());
  let bedrock = if let Some(path) = bedrock_found { EditionStatus { available: true, detail: format!("Minecraft for Windows app data found at {}", path.display()) } } else { EditionStatus { available: false, detail: "No Minecraft for Windows package data found".into() } };
  MinecraftStatus { java, bedrock }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![app_info, detect_minecraft_installations])
    .run(tauri::generate_context!())
    .expect("error while running TextureForge");
}
