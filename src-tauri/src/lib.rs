use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{env, fs, io::{Cursor, Read}, path::{Path, PathBuf}, sync::Mutex, time::{Duration, Instant}};
use tauri::State;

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


#[derive(Default)]
struct MicrosoftAuthState {
  flow: Mutex<Option<DeviceFlow>>,
  account: Mutex<Option<MicrosoftAccount>>,
}
#[derive(Clone)]
struct DeviceFlow {
  client_id: String,
  device_code: String,
  interval: u64,
  expires_at: Instant,
}
struct MicrosoftAccount {
  gamertag: String,
  microsoft_access_token: String,
  xbox_token: String,
  xsts_token: String,
  minecraft_access_token: Option<String>,
}
#[derive(Deserialize)]
struct DeviceCodeResponse {
  device_code: String,
  user_code: String,
  verification_uri: String,
  #[serde(default)]
  verification_uri_complete: Option<String>,
  #[serde(default = "default_poll_interval")]
  interval: u64,
  expires_in: u64,
}
fn default_poll_interval() -> u64 { 5 }
#[derive(Serialize)]
struct DeviceCodeInfo {
  user_code: String,
  verification_uri: String,
  verification_uri_complete: Option<String>,
  interval: u64,
  expires_in: u64,
}
#[derive(Serialize)]
struct MicrosoftSignInResult { gamertag: String, minecraft_profile: bool }
#[derive(Serialize)]
struct MicrosoftAuthStatus { connected: bool, gamertag: Option<String> }

fn api_error(value: &Value, fallback: &str) -> String {
  value.get("error_description").or_else(|| value.get("Message")).or_else(|| value.get("message")).or_else(|| value.get("error"))
    .and_then(Value::as_str).unwrap_or(fallback).to_string()
}

#[tauri::command]
async fn start_microsoft_device_flow(state: State<'_, MicrosoftAuthState>, client_id: String) -> Result<DeviceCodeInfo, String> {
  if client_id.trim().is_empty() { return Err("Microsoft app Client ID is missing".into()); }
  let client = reqwest::Client::builder().timeout(Duration::from_secs(20)).build().map_err(|e| format!("Could not initialize Microsoft network client: {e}"))?;
  let response = client.post("https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode")
    .form(&[("client_id", client_id.trim()), ("scope", "XboxLive.signin offline_access")])
    .send().await.map_err(|e| format!("Could not reach Microsoft sign-in: {e}"))?;
  let status = response.status();
  let body: Value = response.json().await.map_err(|e| format!("Microsoft returned an unreadable response: {e}"))?;
  if !status.is_success() { return Err(api_error(&body, "Microsoft could not start device sign-in")); }
  let device: DeviceCodeResponse = serde_json::from_value(body).map_err(|e| format!("Microsoft device-code response was incomplete: {e}"))?;
  let info = DeviceCodeInfo { user_code: device.user_code.clone(), verification_uri: device.verification_uri.clone(),
    verification_uri_complete: device.verification_uri_complete.clone(), interval: device.interval, expires_in: device.expires_in };
  *state.flow.lock().map_err(|_| "Authentication state is unavailable")? = Some(DeviceFlow {
    client_id, device_code: device.device_code, interval: device.interval.max(5),
    expires_at: Instant::now() + Duration::from_secs(device.expires_in),
  });
  *state.account.lock().map_err(|_| "Authentication state is unavailable")? = None;
  Ok(info)
}

#[tauri::command]
async fn complete_microsoft_device_sign_in(state: State<'_, MicrosoftAuthState>) -> Result<MicrosoftSignInResult, String> {
  let flow = state.flow.lock().map_err(|_| "Authentication state is unavailable")?.clone()
    .ok_or("No active Microsoft sign-in. Press Connect to request a new code.")?;
  let client = reqwest::Client::new();
  let token_url = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";
  let mut interval = flow.interval;
  let microsoft_token = loop {
    let still_active = state.flow.lock().map_err(|_| "Authentication state is unavailable")?
      .as_ref().map(|f| f.device_code == flow.device_code).unwrap_or(false);
    if !still_active { return Err("Microsoft sign-in was cancelled".into()); }
    if Instant::now() >= flow.expires_at {
      *state.flow.lock().map_err(|_| "Authentication state is unavailable")? = None;
      return Err("Microsoft sign-in code expired. Press Connect to try again.".into());
    }
    tokio::time::sleep(Duration::from_secs(interval)).await;
    let response = client.post(token_url).form(&[
      ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
      ("client_id", flow.client_id.as_str()), ("device_code", flow.device_code.as_str())
    ]).send().await.map_err(|e| format!("Could not check Microsoft sign-in: {e}"))?;
    let status = response.status();
    let body: Value = response.json().await.map_err(|e| format!("Microsoft returned an unreadable token response: {e}"))?;
    if status.is_success() {
      if let Some(token) = body.get("access_token").and_then(Value::as_str) { break token.to_string(); }
      return Err("Microsoft approved sign-in but did not return an access token".into());
    }
    match body.get("error").and_then(Value::as_str).unwrap_or("") {
      "authorization_pending" => continue,
      "slow_down" => { interval += 5; continue; },
      "authorization_declined" => return Err("Microsoft sign-in was declined".into()),
      "expired_token" => return Err("Microsoft sign-in code expired. Press Connect to try again.".into()),
      _ => return Err(api_error(&body, "Microsoft sign-in failed")),
    }
  };
  *state.flow.lock().map_err(|_| "Authentication state is unavailable")? = None;

  let xbox_response = client.post("https://user.auth.xboxlive.com/user/authenticate")
    .header("Accept", "application/json").json(&json!({
      "Properties": {"AuthMethod":"RPS","SiteName":"user.auth.xboxlive.com","RpsTicket":format!("d={microsoft_token}")},
      "RelyingParty":"http://auth.xboxlive.com","TokenType":"JWT"
    })).send().await.map_err(|e| format!("Could not reach Xbox authentication: {e}"))?;
  let xbox_status = xbox_response.status();
  let xbox: Value = xbox_response.json().await.map_err(|e| format!("Xbox returned an unreadable response: {e}"))?;
  if !xbox_status.is_success() { return Err(api_error(&xbox, "Xbox account authentication failed")); }
  let xbox_token = xbox.get("Token").and_then(Value::as_str).ok_or("Xbox did not return an authentication token. Check that this Microsoft account has an Xbox profile.")?.to_string();

  let xsts_response = client.post("https://xsts.auth.xboxlive.com/xsts/authorize")
    .header("Accept", "application/json").json(&json!({
      "Properties":{"SandboxId":"RETAIL","UserTokens":[xbox_token]},
      "RelyingParty":"rp://api.minecraftservices.com/","TokenType":"JWT"
    })).send().await.map_err(|e| format!("Could not reach Xbox security validation: {e}"))?;
  let xsts_status = xsts_response.status();
  let xsts: Value = xsts_response.json().await.map_err(|e| format!("Xbox security validation returned an unreadable response: {e}"))?;
  if !xsts_status.is_success() { return Err(format!("Xbox security validation failed: {}", api_error(&xsts, "account not accepted"))); }
  let xsts_token = xsts.get("Token").and_then(Value::as_str).ok_or("Xbox security validation did not return a token")?.to_string();
  let xui = xsts.pointer("/DisplayClaims/xui/0").ok_or("Xbox did not return account claims")?;
  let gamertag = xui.get("gtg").and_then(Value::as_str).unwrap_or("Xbox account").to_string();
  let uhs = xui.get("uhs").and_then(Value::as_str).ok_or("Xbox did not return the user hash required by Minecraft services")?;

  // Minecraft profile access is optional: Xbox identity is already established above.
  let mc_response = client.post("https://api.minecraftservices.com/authentication/login_with_xbox")
    .json(&json!({"identityToken": format!("XBL3.0 x={uhs};{xsts_token}")}))
    .send().await;
  let minecraft_access_token = if let Ok(response) = mc_response {
    if response.status().is_success() {
      response.json::<Value>().await.ok().and_then(|v| v.get("access_token").and_then(Value::as_str).map(str::to_string))
    } else { None }
  } else { None };

  *state.account.lock().map_err(|_| "Authentication state is unavailable")? = Some(MicrosoftAccount {
    gamertag: gamertag.clone(), microsoft_access_token: microsoft_token, xbox_token, xsts_token, minecraft_access_token: minecraft_access_token.clone()
  });
  *state.flow.lock().map_err(|_| "Authentication state is unavailable")? = None;
  Ok(MicrosoftSignInResult { gamertag, minecraft_profile: minecraft_access_token.is_some() })
}

#[tauri::command]
fn microsoft_auth_status(state: State<'_, MicrosoftAuthState>) -> Result<MicrosoftAuthStatus, String> {
  let account = state.account.lock().map_err(|_| "Authentication state is unavailable")?;
  Ok(match account.as_ref() {
    Some(account) => MicrosoftAuthStatus { connected: true, gamertag: Some(account.gamertag.clone()) },
    None => MicrosoftAuthStatus { connected: false, gamertag: None },
  })
}

#[tauri::command]
fn logout_microsoft(state: State<'_, MicrosoftAuthState>) -> Result<(), String> {
  *state.flow.lock().map_err(|_| "Authentication state is unavailable")? = None;
  *state.account.lock().map_err(|_| "Authentication state is unavailable")? = None;
  Ok(())
}

#[tauri::command]
fn cancel_microsoft_device_sign_in(state: State<'_, MicrosoftAuthState>) -> Result<(), String> {
  *state.flow.lock().map_err(|_| "Authentication state is unavailable")? = None;
  Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .manage(MicrosoftAuthState::default())
    .invoke_handler(tauri::generate_handler![app_info, detect_minecraft_installations, install_resource_pack, start_microsoft_device_flow, complete_microsoft_device_sign_in, cancel_microsoft_device_sign_in, microsoft_auth_status, logout_microsoft])
    .run(tauri::generate_context!())
    .expect("error while running TextureForge");
}
