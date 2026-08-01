//! HeatIris desktop shell (Tauri 2).
//!
//! Spawns local `heatiris serve` (Node sidecar) on 127.0.0.1,
//! then navigates the webview to `/index.html` (Home) with menu: Home / Table / Graph / Settings.

#![cfg_attr(mobile, tauri::mobile_entry_point)]

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use tauri::{
  image::Image,
  menu::{MenuBuilder, MenuItemBuilder},
  Manager, RunEvent, WindowEvent,
};

const DEFAULT_PORT: u16 = 7788;
const HOST: &str = "127.0.0.1";

struct ServeState {
  child: Mutex<Option<Child>>,
  port: u16,
}

fn default_port() -> u16 {
  std::env::var("HEATIRIS_PORT")
    .ok()
    .and_then(|s| s.parse().ok())
    .unwrap_or(DEFAULT_PORT)
}

/// True if we can bind `127.0.0.1:port` (more reliable than connect-probe on Windows).
fn port_bindable(port: u16) -> bool {
  match TcpListener::bind((HOST, port)) {
    Ok(listener) => {
      drop(listener);
      true
    }
    Err(_) => false,
  }
}

/// Prefer HEATIRIS_PORT / 7788; if busy, try the next few ports.
fn pick_listen_port() -> u16 {
  let start = default_port();
  for offset in 0u16..32 {
    let port = start.saturating_add(offset);
    if port_bindable(port) {
      return port;
    }
  }
  start
}

/// Windows `canonicalize()` yields `\\?\D:\...` which breaks Node's module resolver (EISDIR on `D:`).
fn strip_extended_path(p: PathBuf) -> PathBuf {
  let s = p.to_string_lossy();
  if let Some(rest) = s.strip_prefix(r"\\?\") {
    if let Some(unc) = rest.strip_prefix(r"UNC\") {
      return PathBuf::from(format!(r"\\{unc}"));
    }
    return PathBuf::from(rest);
  }
  p
}

fn first_existing_file(candidates: impl IntoIterator<Item = PathBuf>) -> Option<PathBuf> {
  for p in candidates {
    if p.is_file() {
      return Some(strip_extended_path(p));
    }
    if let Ok(c) = p.canonicalize() {
      let c = strip_extended_path(c);
      if c.is_file() {
        return Some(c);
      }
    }
  }
  None
}

fn exe_dir() -> Option<PathBuf> {
  std::env::current_exe()
    .ok()
    .and_then(|p| p.parent().map(|d| strip_extended_path(d.to_path_buf())))
}

/// Collect ancestor directories from a start path (inclusive) up to filesystem root.
fn ancestors_of(start: &Path) -> Vec<PathBuf> {
  let mut out = Vec::new();
  let mut cur = Some(start);
  while let Some(p) = cur {
    out.push(p.to_path_buf());
    cur = p.parent();
  }
  out
}

fn cli_candidates_near(base: &Path) -> Vec<PathBuf> {
  let mut out = Vec::new();
  // Direct neighbors (portable / bundled layout)
  out.push(base.join("heatiris.mjs"));
  out.push(base.join("bin").join("heatiris.mjs"));
  out.push(base.join("resources").join("heatiris.mjs"));
  out.push(
    base
      .join("resources")
      .join("cli")
      .join("bin")
      .join("heatiris.mjs"),
  );

  for anc in ancestors_of(base) {
    // opensource/heatiris layout
    out.push(
      anc
        .join("packages")
        .join("cli")
        .join("bin")
        .join("heatiris.mjs"),
    );
    // upstream monorepo layout
    out.push(
      anc
        .join("packages")
        .join("heatiris-cli")
        .join("bin")
        .join("heatiris.mjs"),
    );
    out.push(
      anc
        .join("opensource")
        .join("heatiris")
        .join("packages")
        .join("cli")
        .join("bin")
        .join("heatiris.mjs"),
    );
  }
  out
}

/// Resolve `heatiris.mjs` — env, next to exe / resources, then opensource / monorepo trees.
fn resolve_cli_entry(app: &tauri::AppHandle) -> Option<PathBuf> {
  if let Ok(p) = std::env::var("HEATIRIS_CLI") {
    let pb = PathBuf::from(p);
    if pb.is_file() {
      return Some(strip_extended_path(pb));
    }
  }

  let mut candidates: Vec<PathBuf> = Vec::new();

  if let Some(dir) = exe_dir() {
    candidates.extend(cli_candidates_near(&dir));
  }

  if let Ok(cwd) = std::env::current_dir() {
    candidates.extend(cli_candidates_near(&cwd));
  }

  if let Ok(res) = app.path().resource_dir() {
    let res = strip_extended_path(res);
    candidates.extend(cli_candidates_near(&res));
  }

  // Compile-time layout (dev / same-machine release builds)
  let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
  candidates.extend(cli_candidates_near(&manifest_dir));
  candidates.push(manifest_dir.join("../../packages/cli/bin/heatiris.mjs"));
  candidates.push(manifest_dir.join("../../../../packages/heatiris-cli/bin/heatiris.mjs"));

  first_existing_file(candidates)
}

fn resolve_data_dir(app: &tauri::AppHandle) -> PathBuf {
  if let Ok(p) = std::env::var("HEATIRIS_DATA_DIR") {
    return strip_extended_path(PathBuf::from(p));
  }
  strip_extended_path(
    app
      .path()
      .app_data_dir()
      .unwrap_or_else(|_| PathBuf::from(".heatiris")),
  )
}

/// Reject Windows shell wrappers — spawning via cmd.exe/bat flashes a console even with CREATE_NO_WINDOW.
#[cfg(windows)]
fn is_node_shell_wrapper(p: &Path) -> bool {
  match p
    .extension()
    .and_then(|e| e.to_str())
    .map(|e| e.to_ascii_lowercase())
    .as_deref()
  {
    Some("cmd") | Some("bat") => true,
    _ => false,
  }
}

#[cfg(windows)]
fn accept_node_binary(p: PathBuf) -> Option<PathBuf> {
  if !p.is_file() || is_node_shell_wrapper(&p) {
    return None;
  }
  Some(strip_extended_path(p))
}

/// Locate `node` for GUI/release launches where PATH may omit nvm/fnm/installer dirs.
fn resolve_node() -> Result<PathBuf, String> {
  if let Ok(p) = std::env::var("HEATIRIS_NODE") {
    let pb = PathBuf::from(p);
    #[cfg(windows)]
    {
      if is_node_shell_wrapper(&pb) {
        // Prefer real node.exe beside the wrapper (nvm/fnm often put node.cmd first on PATH).
        if let Some(dir) = pb.parent() {
          let exe = dir.join("node.exe");
          if let Some(ok) = accept_node_binary(exe) {
            return Ok(ok);
          }
        }
        return Err(format!(
          "HEATIRIS_NODE points to a .cmd/.bat wrapper ({}), set it to node.exe instead",
          pb.display()
        ));
      }
    }
    if pb.is_file() {
      return Ok(strip_extended_path(pb));
    }
    return Err(format!(
      "HEATIRIS_NODE is set but not a file: {}",
      pb.display()
    ));
  }

  let mut candidates: Vec<PathBuf> = Vec::new();

  // `where node` / `which node` (works even when PATH is incomplete for CreateProcess in some cases)
  #[cfg(windows)]
  {
    if let Some(p) = windows_where("node.exe") {
      candidates.push(p);
    }
    if let Some(p) = windows_where("node") {
      candidates.push(p);
    }
  }
  #[cfg(not(windows))]
  {
    if let Some(p) = unix_which("node") {
      candidates.push(p);
    }
  }

  // PATH walk — never pick node.cmd / node.bat (they open a visible console under CreateProcess)
  if let Ok(path_var) = std::env::var("PATH") {
    for entry in std::env::split_paths(&path_var) {
      #[cfg(windows)]
      {
        candidates.push(entry.join("node.exe"));
      }
      #[cfg(not(windows))]
      {
        candidates.push(entry.join("node"));
      }
    }
  }

  // Common Windows install locations
  #[cfg(windows)]
  {
    let pf = std::env::var_os("ProgramFiles").map(PathBuf::from);
    let pf86 = std::env::var_os("ProgramFiles(x86)").map(PathBuf::from);
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    let user = std::env::var_os("USERPROFILE").map(PathBuf::from);
    let home = user.clone();

    if let Some(pf) = pf {
      candidates.push(pf.join("nodejs").join("node.exe"));
    }
    if let Some(pf86) = pf86 {
      candidates.push(pf86.join("nodejs").join("node.exe"));
    }
    if let Some(local) = &local {
      candidates.push(
        local
          .join("Programs")
          .join("nodejs")
          .join("node.exe"),
      );
      // fnm
      let fnm = local.join("fnm_multishells");
      if fnm.is_dir() {
        if let Ok(rd) = std::fs::read_dir(&fnm) {
          for ent in rd.flatten() {
            candidates.push(ent.path().join("node.exe"));
          }
        }
      }
    }
    if let Some(home) = &home {
      // nvm-windows: %NVM_HOME% or %USERPROFILE%\AppData\Roaming\nvm
      if let Ok(nvm) = std::env::var("NVM_SYMLINK") {
        candidates.push(PathBuf::from(nvm).join("node.exe"));
      }
      if let Ok(nvm_home) = std::env::var("NVM_HOME") {
        // active version via symlink usually in NVM_SYMLINK; also scan versions
        let versions = PathBuf::from(&nvm_home);
        if versions.is_dir() {
          if let Ok(rd) = std::fs::read_dir(versions) {
            for ent in rd.flatten() {
              candidates.push(ent.path().join("node.exe"));
            }
          }
        }
      }
      candidates.push(
        home
          .join("AppData")
          .join("Roaming")
          .join("nvm")
          .join("nodejs")
          .join("node.exe"),
      );
      // volta
      candidates.push(home.join(".volta").join("bin").join("node.exe"));
      // fnm default
      candidates.push(home.join(".fnm").join("current").join("node.exe"));
    }
  }

  #[cfg(not(windows))]
  {
    if let Ok(home) = std::env::var("HOME") {
      let home = PathBuf::from(home);
      candidates.push(home.join(".nvm/current/bin/node"));
      candidates.push(home.join(".fnm/current/bin/node"));
      candidates.push(home.join(".volta/bin/node"));
      candidates.push(PathBuf::from("/usr/local/bin/node"));
      candidates.push(PathBuf::from("/usr/bin/node"));
    }
  }

  // Prefer real node.exe only — never .cmd/.bat wrappers (CREATE_NO_WINDOW is ineffective on them)
  #[cfg(windows)]
  {
    for p in candidates {
      if let Some(ok) = accept_node_binary(p) {
        return Ok(ok);
      }
    }
  }
  #[cfg(not(windows))]
  {
    if let Some(p) = first_existing_file(candidates) {
      return Ok(p);
    }
  }

  Err(
    "Node.js not found. Install Node ≥ 20, or set HEATIRIS_NODE to node.exe. \
GUI launches often miss nvm/fnm PATH — use the official Node installer or set HEATIRIS_NODE."
      .into(),
  )
}

#[cfg(windows)]
fn windows_where(name: &str) -> Option<PathBuf> {
  use std::os::windows::process::CommandExt;
  const CREATE_NO_WINDOW: u32 = 0x0800_0000;
  let mut cmd = Command::new("where.exe");
  cmd
    .arg(name)
    .stdout(Stdio::piped())
    .stderr(Stdio::null())
    .stdin(Stdio::null())
    .creation_flags(CREATE_NO_WINDOW);
  let output = cmd.output().ok()?;
  if !output.status.success() {
    return None;
  }
  let text = String::from_utf8_lossy(&output.stdout);
  for line in text.lines() {
    let p = PathBuf::from(line.trim());
    // Skip .cmd/.bat — `where node` often lists the shim first
    if let Some(ok) = accept_node_binary(p) {
      return Some(ok);
    }
  }
  None
}

#[cfg(not(windows))]
fn unix_which(name: &str) -> Option<PathBuf> {
  let output = Command::new("which")
    .arg(name)
    .stdout(Stdio::piped())
    .stderr(Stdio::null())
    .stdin(Stdio::null())
    .output()
    .ok()?;
  if !output.status.success() {
    return None;
  }
  let text = String::from_utf8_lossy(&output.stdout);
  let line = text.lines().next()?.trim();
  let p = PathBuf::from(line);
  if p.is_file() {
    Some(strip_extended_path(p))
  } else {
    None
  }
}

fn wait_for_port(host: &str, port: u16, timeout: Duration) -> bool {
  let start = Instant::now();
  while start.elapsed() < timeout {
    if TcpStream::connect((host, port)).is_ok() {
      return true;
    }
    thread::sleep(Duration::from_millis(150));
  }
  false
}

/// Lightweight GET /api/health — detect an already-running heatiris serve (orphan reuse).
fn heatiris_health_ok(port: u16) -> bool {
  let addr = SocketAddr::from(([127, 0, 0, 1], port));
  let mut stream = match TcpStream::connect_timeout(&addr, Duration::from_millis(400)) {
    Ok(s) => s,
    Err(_) => return false,
  };
  let _ = stream.set_read_timeout(Some(Duration::from_millis(800)));
  let _ = stream.set_write_timeout(Some(Duration::from_millis(800)));
  let req = format!(
    "GET /api/health HTTP/1.1\r\nHost: {HOST}:{port}\r\nConnection: close\r\n\r\n"
  );
  if stream.write_all(req.as_bytes()).is_err() {
    return false;
  }
  let mut buf = Vec::new();
  let _ = stream.read_to_end(&mut buf);
  let body = String::from_utf8_lossy(&buf);
  body.contains("\"service\":\"heatiris\"") || (body.contains("\"ok\":true") && body.contains("heatiris"))
}

fn resolve_client_dir(cli: &Path) -> Option<PathBuf> {
  if let Ok(p) = std::env::var("HEATIRIS_CLIENT_DIR") {
    let pb = PathBuf::from(p);
    if pb.join("graph.html").is_file() {
      return Some(strip_extended_path(pb));
    }
  }

  // packages/(cli|heatiris-cli)/bin/heatiris.mjs → ../../../client (opensource)
  // or → ../../../opensource/heatiris/client (monorepo)
  let bin = cli.parent()?;
  let pkg = bin.parent()?;
  let packages = pkg.parent()?;
  let root = packages.parent()?;

  let candidates = [
    root.join("client"),
    root
      .join("opensource")
      .join("heatiris")
      .join("client"),
    packages
      .join("..")
      .join("opensource")
      .join("heatiris")
      .join("client"),
    // From monorepo packages/heatiris-cli: ../../opensource/heatiris/client
    pkg
      .join("..")
      .join("..")
      .join("opensource")
      .join("heatiris")
      .join("client"),
  ];

  for d in candidates {
    if d.join("graph.html").is_file() {
      return Some(strip_extended_path(d));
    }
    if let Ok(c) = d.canonicalize() {
      let c = strip_extended_path(c);
      if c.join("graph.html").is_file() {
        return Some(c);
      }
    }
  }

  // Walk ancestors for client/graph.html
  for anc in ancestors_of(root) {
    let d = anc.join("client");
    if d.join("graph.html").is_file() {
      return Some(strip_extended_path(d));
    }
    let d = anc
      .join("opensource")
      .join("heatiris")
      .join("client");
    if d.join("graph.html").is_file() {
      return Some(strip_extended_path(d));
    }
  }

  None
}

fn spawn_serve(cli: &Path, data_dir: &Path, port: u16) -> Result<Child, String> {
  let node = resolve_node()?;
  let cli = strip_extended_path(cli.to_path_buf());
  let data_dir = strip_extended_path(data_dir.to_path_buf());
  let work_dir = cli
    .parent()
    .and_then(|p| p.parent()) // bin/ → package root
    .map(|p| p.to_path_buf())
    .unwrap_or_else(|| PathBuf::from("."));
  let client_dir = resolve_client_dir(&cli);

  // Ensure child's PATH includes node dir (tsx / native addons often need it)
  let mut path_env = std::env::var_os("PATH").unwrap_or_default();
  if let Some(node_dir) = node.parent() {
    let mut entries = vec![node_dir.to_path_buf()];
    for p in std::env::split_paths(&path_env) {
      entries.push(p);
    }
    if let Ok(joined) = std::env::join_paths(entries) {
      path_env = joined;
    }
  }

  let mut cmd = Command::new(&node);
  cmd
    .arg(&cli)
    .arg("serve")
    .arg("--port")
    .arg(port.to_string())
    .arg("--data-dir")
    .arg(&data_dir);
  if let Some(ref cd) = client_dir {
    cmd.arg("--client-dir").arg(cd);
    eprintln!("[HeatIris] clientDir={}", cd.display());
  } else {
    eprintln!(
      "[HeatIris] WARN: client/graph.html not found next to CLI; serve may 404 static pages"
    );
  }
  cmd
    .current_dir(&work_dir)
    .env("PATH", &path_env)
    .env("Path", &path_env)
    .stdout(Stdio::piped())
    .stderr(Stdio::piped())
    .stdin(Stdio::null());

  // Windows: hide child console. CREATE_NO_WINDOW alone is enough for node.exe;
  // OR CREATE_NEW_PROCESS_GROUP so the child is not tied to a visible console group.
  // Avoid DETACHED_PROCESS here — it can break piped stdout/stderr we drain below.
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    cmd.creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP);
  }

  eprintln!(
    "[HeatIris] node={} cli={} workDir={}",
    node.display(),
    cli.display(),
    work_dir.display()
  );

  let mut child = cmd.spawn().map_err(|e| {
    format!(
      "failed to spawn `{} {} serve`: {e}\n\
Set HEATIRIS_NODE to your node.exe if PATH is incomplete for GUI apps.",
      node.display(),
      cli.display()
    )
  })?;

  // Drain logs so the pipe never fills
  if let Some(out) = child.stdout.take() {
    thread::spawn(move || {
      let reader = BufReader::new(out);
      for line in reader.lines().flatten() {
        eprintln!("[heatiris serve] {line}");
      }
    });
  }
  if let Some(err) = child.stderr.take() {
    thread::spawn(move || {
      let reader = BufReader::new(err);
      for line in reader.lines().flatten() {
        eprintln!("[heatiris serve:err] {line}");
      }
    });
  }

  Ok(child)
}

fn stop_child(child: &mut Option<Child>) {
  if let Some(mut c) = child.take() {
    let _ = c.kill();
    let _ = c.wait();
  }
}

fn navigate(app: &tauri::AppHandle, path: &str, port: u16) {
  let url = format!("http://{HOST}:{port}{path}");
  if let Some(win) = app.get_webview_window("main") {
    match url.parse() {
      Ok(parsed) => {
        if let Err(e) = win.navigate(parsed) {
          eprintln!("[HeatIris] navigate({url}) failed: {e}");
        } else {
          eprintln!("[HeatIris] navigate → {url}");
          // navigate replaces the document; re-inject __HEATIRIS_PORT__ on the new page so
          // client JS can reach loopback when still on asset:// or before relative URLs apply.
          announce_serve_port(app, port);
        }
      }
      Err(e) => eprintln!("[HeatIris] bad url {url}: {e}"),
    }
  } else {
    eprintln!("[HeatIris] navigate skipped — window 'main' missing ({url})");
  }
}

/// Tell boot splash / client which port to poll (`asset://` → localhost is cross-origin).
fn announce_serve_port(app: &tauri::AppHandle, port: u16) {
  if let Some(win) = app.get_webview_window("main") {
    let js = format!(
      "window.__HEATIRIS_PORT__={port};\
       try{{window.dispatchEvent(new CustomEvent('heatiris:port',{{detail:{port}}}));}}catch(e){{}}"
    );
    if let Err(e) = win.eval(&js) {
      eprintln!("[HeatIris] announce port eval failed: {e}");
    }
  }
}

fn show_boot_error(app: &tauri::AppHandle, message: &str) {
  let msg = serde_json::to_string(&format!("Failed to start local serve\n\n{message}")).unwrap_or_else(|_| {
    "\"Failed to start local serve\"".into()
  });
  let hint = serde_json::to_string(
    "Fix: install Node.js ≥ 20, then either relaunch this app or run:\n\
node <repo>/packages/cli/bin/heatiris.mjs serve --port 7788 --client-dir <repo>/client\n\n\
Or set HEATIRIS_NODE / HEATIRIS_CLI environment variables.",
  )
  .unwrap_or_else(|_| "\"See HeatIris app README\"".into());

  if let Some(win) = app.get_webview_window("main") {
    let js = format!(
      "(function(){{\
        var s=document.getElementById('status');\
        if(s){{s.textContent={msg};s.style.color='#f85149';s.style.whiteSpace='pre-wrap';s.style.textAlign='left';}}\
        var h=document.querySelector('.hint');\
        if(h){{h.textContent={hint};h.style.whiteSpace='pre-wrap';h.style.textAlign='left';}}\
        var p=document.querySelector('.card > p');\
        if(p){{p.textContent='Could not start heatiris serve';}}\
      }})()",
      msg = msg,
      hint = hint,
    );
    let _ = win.eval(&js);
  }
  eprintln!("[HeatIris] SETUP ERROR: {message}");
}

/// Start serve (or reuse healthy orphan), return listen port.
fn ensure_serve(app: &tauri::AppHandle, data_dir: &Path) -> Result<(u16, Option<Child>), String> {
  let preferred = default_port();

  // Reuse an already-healthy heatiris on the preferred port (common after crash / second launch).
  if heatiris_health_ok(preferred) {
    eprintln!("[HeatIris] reusing existing serve on {preferred}");
    return Ok((preferred, None));
  }

  let cli = resolve_cli_entry(app).ok_or_else(|| {
    "heatiris.mjs not found.\n\
Set HEATIRIS_CLI to the absolute path of heatiris.mjs,\n\
or run from the opensource/heatiris checkout so packages/cli is discoverable."
      .to_string()
  })?;

  let start_port = pick_listen_port();
  let mut last_err = format!("could not bind any port from {start_port}");

  for offset in 0u16..32 {
    let port = start_port.saturating_add(offset);

    // Another heatiris may have appeared while we were resolving node/cli
    if heatiris_health_ok(port) {
      eprintln!("[HeatIris] reusing existing serve on {port}");
      return Ok((port, None));
    }

    if offset > 0 && !port_bindable(port) {
      continue;
    }

    eprintln!(
      "[HeatIris] spawning serve — cli={} dataDir={} port={}",
      cli.display(),
      data_dir.display(),
      port
    );

    let mut child = match spawn_serve(&cli, data_dir, port) {
      Ok(c) => c,
      Err(e) => {
        last_err = e;
        // Node missing is fatal — don't burn ports
        if last_err.contains("Node.js not found") || last_err.contains("HEATIRIS_NODE") {
          return Err(last_err);
        }
        continue;
      }
    };

    // Give Node a moment to bind or exit with EADDRINUSE
    thread::sleep(Duration::from_millis(400));
    match child.try_wait() {
      Ok(Some(status)) => {
        last_err = format!("serve exited early on port {port} ({status})");
        eprintln!("[HeatIris] {last_err}; trying next port");
        continue;
      }
      Ok(None) => {
        if wait_for_port(HOST, port, Duration::from_secs(20)) {
          // Confirm it's really our API (not a random TCP acceptor)
          let deadline = Instant::now() + Duration::from_secs(5);
          while Instant::now() < deadline {
            if heatiris_health_ok(port) {
              return Ok((port, Some(child)));
            }
            thread::sleep(Duration::from_millis(150));
          }
          // Port open but health not ready — still navigate; boot will poll
          return Ok((port, Some(child)));
        }
        last_err = format!("serve on {port} did not accept connections");
        eprintln!("[HeatIris] {last_err}; killing");
        let _ = child.kill();
        let _ = child.wait();
      }
      Err(e) => {
        last_err = format!("try_wait error on {port}: {e}");
        eprintln!("[HeatIris] {last_err}");
        let _ = child.kill();
        let _ = child.wait();
      }
    }
  }

  Err(format!(
    "{last_err}\nCLI: {}\nFree the port or set HEATIRIS_PORT.",
    cli.display()
  ))
}

/// Apply window/taskbar icon at runtime so `tauri dev` also shows the mark
/// (bundle icons alone are often ignored until a full rebuild/pack).
fn apply_window_icon(app: &tauri::AppHandle) {
  let Some(window) = app.get_webview_window("main") else {
    return;
  };

  let mut candidates: Vec<PathBuf> = Vec::new();
  if let Some(dir) = exe_dir() {
    candidates.push(dir.join("icons").join("icon.ico"));
    candidates.push(dir.join("icon.ico"));
    candidates.push(dir.join("icons").join("128x128.png"));
  }
  // Dev: icons live next to the Tauri crate / app package.
  candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("icons").join("icon.ico"));
  candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("icons").join("128x128.png"));

  for path in candidates {
    if !path.is_file() {
      continue;
    }
    match Image::from_path(&path) {
      Ok(img) => {
        if let Err(e) = window.set_icon(img) {
          eprintln!("[HeatIris] set_icon({}): {e}", path.display());
        } else {
          eprintln!("[HeatIris] window icon: {}", path.display());
          return;
        }
      }
      Err(e) => eprintln!("[HeatIris] icon load {}: {e}", path.display()),
    }
  }

  // Embedded fallback (compiled into the binary).
  match Image::from_bytes(include_bytes!("../icons/icon.ico")) {
    Ok(img) => {
      if let Err(e) = window.set_icon(img) {
        eprintln!("[HeatIris] set_icon(embedded ico): {e}");
      }
    }
    Err(e) => eprintln!("[HeatIris] embedded icon decode failed: {e}"),
  }
}

fn handoff_to_serve(app: &tauri::AppHandle, port: u16) {
  announce_serve_port(app, port);
  navigate(app, "/index.html", port);

  // WebView2 sometimes ignores the first navigate while still on about:blank / asset boot.
  let retry = app.clone();
  thread::spawn(move || {
    for delay_ms in [400u64, 1200] {
      thread::sleep(Duration::from_millis(delay_ms));
      announce_serve_port(&retry, port);
      navigate(&retry, "/index.html", port);
    }
  });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_shell::init())
    .setup(move |app| {
      let handle = app.handle().clone();
      let data_dir = resolve_data_dir(&handle);
      let _ = std::fs::create_dir_all(&data_dir);

      // Belt-and-suspenders: maximize even if WindowConfig.maximized is ignored
      if let Some(win) = handle.get_webview_window("main") {
        if let Err(e) = win.maximize() {
          eprintln!("[HeatIris] maximize failed: {e}");
        }
      }

      let (port, child) = match ensure_serve(&handle, &data_dir) {
        Ok(v) => v,
        Err(e) => {
          show_boot_error(&handle, &e);
          // Keep window open with actionable error — do not crash the process.
          app.manage(ServeState {
            child: Mutex::new(None),
            port: default_port(),
          });
          return Ok(());
        }
      };

      app.manage(ServeState {
        child: Mutex::new(child),
        port,
      });

      // Native menu: Home / Table / Graph / Settings (English)
      let home = MenuItemBuilder::with_id("nav_home", "Home").build(app)?;
      let table = MenuItemBuilder::with_id("nav_table", "Table").build(app)?;
      let graph = MenuItemBuilder::with_id("nav_graph", "Graph").build(app)?;
      let settings = MenuItemBuilder::with_id("nav_settings", "Settings").build(app)?;
      let menu = MenuBuilder::new(app)
        .item(&home)
        .item(&table)
        .item(&graph)
        .item(&settings)
        .build()?;
      app.set_menu(menu)?;

      app.on_menu_event(move |app, event| {
        let state = app.state::<ServeState>();
        match event.id().as_ref() {
          "nav_home" => navigate(app, "/index.html", state.port),
          "nav_table" => navigate(app, "/table.html", state.port),
          "nav_graph" => navigate(app, "/graph.html", state.port),
          "nav_settings" => navigate(app, "/index.html#sync", state.port),
          _ => {}
        }
      });

      apply_window_icon(&handle);
      handoff_to_serve(&handle, port);
      Ok(())
    })
    .on_window_event(|window, event| {
      if let WindowEvent::CloseRequested { .. } = event {
        if let Some(state) = window.app_handle().try_state::<ServeState>() {
          if let Ok(mut guard) = state.child.lock() {
            stop_child(&mut guard);
          }
        }
      }
    })
    .build(tauri::generate_context!())
    .expect("error while building HeatIris")
    .run(|app_handle, event| {
      if let RunEvent::Exit = event {
        if let Some(state) = app_handle.try_state::<ServeState>() {
          if let Ok(mut guard) = state.child.lock() {
            stop_child(&mut guard);
          }
        }
      }
    });
}
