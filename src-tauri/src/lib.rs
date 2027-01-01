use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Serialize;
use std::{env, fs, io::{Cursor, Read}, path::{Path, PathBuf}};

#[derive(Serialize)]
struct EditionStatus { available: bool, detail: String }
#[derive(Serialize)]
struct MinecraftStatus { java: EditionStatus, bedrock: EditionStatus }

#[tauri::command]
fn app_info() -> &'static str { "TextureForge desktop runtime ready" }

fn non_empty_dir(path: &Path) -> bool {
  path.is_dir() && fs::read_dir(path).map(|mut x| x.next().is_some()).unwrap_or(false)
}

#[tauri::command]
fn detect_minecraft_installations() -> MinecraftStatus {
  let appdata = env::var_os("APPDATA").map(PathBuf::from);
  let local = env::var_os("LOCALAPPDATA").map(PathBuf::from);
  let mut java_paths: Vec<PathBuf> = Vec::new();
  if let Some(p) = appdata.as_ref() { java_paths.push(p.join(".minecraft").join("versions")); }
  if let Some(p) = local.as_ref() { java_paths.push(p.join("Packages").join("Microsoft.4297127D64EC6_8wekyb3d8bbwe").join("LocalCache").join("Roaming").join(".minecraft").join("versions")); }
  let java_found = java_paths.iter().find(|p| non_empty_dir(p));
  let java = if let Some(path) = java_found { EditionStatus { available: true, detail: format!("Game versions found in {}", path.display()) } } else { EditionStatus { available: false, detail: "No Java game versions found in the default launcher folder".into() } };
  let bedrock_paths: Vec<PathBuf> = if let Some(p) = local.as_ref() { ["Microsoft.MinecraftUWP_8wekyb3d8bbwe", "Microsoft.MinecraftWindows_8wekyb3d8bbwe", "Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe"].iter().map(|n| p.join("Packages").join(n)).collect() } else { Vec::new() };
  let bedrock_found = bedrock_paths.iter().find(|p| p.is_dir());
  let bedrock = if let Some(path) = bedrock_found { EditionStatus { available: true, detail: format!("Minecraft for Windows app data found at {}", path.display()) } } else { EditionStatus { available: false, detail: "No Minecraft for Windows package data found".into() } };
  MinecraftStatus { java, bedrock }
}

fn clean_pack_name(name: &str) -> String {
  let cleaned: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').take(64).collect();
  if cleaned.is_empty() { "TextureForge-Pack".into() } else { cleaned }
}

#[tauri::command]
fn install_resource_pack(edition: String, pack_name: String, archive_base64: String) -> Result<String, String> {
  let root = env::var_os("APPDATA").map(PathBuf::from).ok_or("Windows APPDATA folder was not found")?;
  let local = env::var_os("LOCALAPPDATA").map(PathBuf::from).ok_or("Windows LOCALAPPDATA folder was not found")?;
  let (target_root, expected_file) = match edition.as_str() {
    "Java" => (root.join(".minecraft").join("resourcepacks"), "pack.mcmeta"),
    "Bedrock" => {
      let packages = local.join("Packages");
      let package = ["Microsoft.MinecraftUWP_8wekyb3d8bbwe", "Microsoft.MinecraftWindows_8wekyb3d8bbwe", "Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe"].iter().map(|n| packages.join(n)).find(|p| p.is_dir()).ok_or("Minecraft for Windows was not detected. Open Bedrock once, then refresh detection.")?;
      (package.join("LocalState").join("games").join("com.mojang").join("resource_packs"), "manifest.json")
    },
    _ => return Err("Unknown Minecraft edition".into())
  };
  let raw = STANDARD.decode(archive_base64).map_err(|_| "Pack data was not valid base64")?;
  if raw.len() > 100 * 1024 * 1024 { return Err("Pack is larger than the 100 MB install limit".into()); }
  let mut archive = zip::ZipArchive::new(Cursor::new(raw)).map_err(|e| format!("Invalid resource pack archive: {e}"))?;
  if archive.len() > 10000 { return Err("Pack contains too many files (10,000 maximum)".into()); }
  let expanded: u64 = (0..archive.len()).map(|i| archive.by_index(i).map(|f| f.size()).unwrap_or(0)).sum();
  if expanded > 250 * 1024 * 1024 { return Err("Expanded pack is larger than the 250 MB safety limit".into()); }
  let has_manifest = (0..archive.len()).any(|i| archive.by_index(i).map(|f| f.name() == expected_file).unwrap_or(false));
  if !has_manifest { return Err(format!("This archive is missing {expected_file}; it does not look like a valid {} pack", edition)); }
  let folder = target_root.join(clean_pack_name(&pack_name));
  if folder.exists() { return Err(format!("A pack named {} is already installed. Remove or rename it in Minecraft first.", folder.file_name().unwrap_or_default().to_string_lossy())); }
  fs::create_dir_all(&target_root).map_err(|e| format!("Could not create Minecraft resource-pack folder: {e}"))?;
  let staging = target_root.join(format!(".textureforge-install-{}", std::process::id()));
  if staging.exists() { fs::remove_dir_all(&staging).map_err(|e| format!("Could not clear previous temporary install: {e}"))?; }
  fs::create_dir(&staging).map_err(|e| format!("Could not create temporary install folder: {e}"))?;
  let extraction = (|| -> Result<(), String> {
    for i in 0..archive.len() {
      let mut file = archive.by_index(i).map_err(|e| format!("Could not read pack file: {e}"))?;
      let Some(relative) = file.enclosed_name() else { continue };
      let output = staging.join(relative);
      if file.is_dir() { fs::create_dir_all(&output).map_err(|e| e.to_string())?; continue; }
      if let Some(parent) = output.parent() { fs::create_dir_all(parent).map_err(|e| e.to_string())?; }
      let mut out = fs::File::create(&output).map_err(|e| format!("Could not write pack file: {e}"))?;
      let mut contents = Vec::new();
      file.read_to_end(&mut contents).map_err(|e| e.to_string())?;
      std::io::Write::write_all(&mut out, &contents).map_err(|e| format!("Could not save pack file: {e}"))?;
    }
    if !staging.join(expected_file).is_file() { return Err(format!("Archive is missing its root {expected_file} file")); }
    Ok(())
  })();
  if let Err(error) = extraction {
    let _ = fs::remove_dir_all(&staging);
    return Err(error);
  }
  if let Err(error) = fs::rename(&staging, &folder) {
    let _ = fs::remove_dir_all(&staging);
    return Err(format!("Could not finish installing the pack: {error}"));
  }
  Ok(folder.to_string_lossy().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![app_info, detect_minecraft_installations, install_resource_pack])
    .run(tauri::generate_context!())
    .expect("error while running TextureForge");
}
