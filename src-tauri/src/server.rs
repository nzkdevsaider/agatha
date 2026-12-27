use std::{
    fs,
    net::{TcpListener, TcpStream},
    process::{Child, Command, Stdio},
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};

use tauri::{AppHandle, Manager};

pub const PORT: u16 = 47821;
const STARTUP_TIMEOUT: Duration = Duration::from_secs(30);
const STARTUP_POLL: Duration = Duration::from_millis(100);

#[derive(Default)]
pub struct Server(Mutex<Option<Child>>);

pub fn start(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    if TcpListener::bind(("127.0.0.1", PORT)).is_err() {
        return Err(format!("Port {PORT} is already in use by another program.").into());
    }

    let executable_dir = std::env::current_exe()?
        .parent()
        .ok_or("The application folder could not be found.")?
        .to_path_buf();
    let bun = executable_dir.join(format!("agatha-bun{}", std::env::consts::EXE_SUFFIX));
    let server_dir = dunce::simplified(&app.path().resource_dir()?).join("server");
    let data_dir = app.path().app_data_dir()?;
    let log_dir = app.path().app_log_dir()?;
    fs::create_dir_all(&log_dir)?;
    let log = fs::File::create(log_dir.join("server.log"))?;

    let mut command = Command::new(bun);
    command
        .arg("server.js")
        .current_dir(server_dir)
        .env("AGATHA_DATA_DIR", data_dir.join("data"))
        .env("AGATHA_BACKUP_DIR", data_dir.join("backups"))
        .env("AGATHA_BIND_HOST", "127.0.0.1")
        .env("AGATHA_PORT", PORT.to_string())
        .env_remove("AGATHA_DB_PATH")
        .stdin(Stdio::piped())
        .stdout(log.try_clone()?)
        .stderr(log);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    *app.state::<Server>().0.lock().unwrap() = Some(command.spawn()?);

    wait_until_ready(app).map_err(|reason| {
        let log_path = log_dir.join("server.log");
        format!("{reason}\n\nDetails: {}", log_path.display()).into()
    })
}

fn wait_until_ready(app: &AppHandle) -> Result<(), &'static str> {
    let deadline = Instant::now() + STARTUP_TIMEOUT;
    while Instant::now() < deadline {
        if let Some(child) = app.state::<Server>().0.lock().unwrap().as_mut() {
            if !matches!(child.try_wait(), Ok(None)) {
                return Err("The Agatha server stopped while starting.");
            }
        }
        if TcpStream::connect(("127.0.0.1", PORT)).is_ok() {
            return Ok(());
        }
        thread::sleep(STARTUP_POLL);
    }
    Err("The Agatha server did not start in time.")
}

pub fn stop(app: &AppHandle) {
    if let Some(mut child) = app.state::<Server>().0.lock().unwrap().take() {
        let _ = child.kill();
        let _ = child.wait();
    }
}
