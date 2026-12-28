//! Connects Claude, Codex, OpenCode and other agents to the Cargo browser.
//!
//! The agent starts this program and speaks MCP with it over stdin and stdout.
//! Tool calls are passed on to a socket that Cargo opens when you allow it.
//! Results are forwarded as they are, without being parsed.
#![warn(clippy::all)]

use std::env;
use std::fmt;
use std::io::{self, BufRead, BufReader, Write};
use std::os::unix::net::UnixStream;
use std::path::PathBuf;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;

const TOOLS: &str = include_str!("tools.json");
const PROTOCOLS: [&str; 4] = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
/// Longer than anything Cargo waits for by itself.
const PATIENCE: Duration = Duration::from_secs(300);

#[derive(Deserialize)]
struct Request<'a> {
    #[serde(borrow)]
    id: Option<&'a RawValue>,
    method: Option<String>,
    #[serde(borrow)]
    params: Option<&'a RawValue>,
}

#[derive(Deserialize)]
struct Call<'a> {
    name: String,
    #[serde(borrow)]
    arguments: Option<&'a RawValue>,
}

#[derive(Deserialize)]
struct Hello {
    #[serde(rename = "protocolVersion")]
    protocol: String,
    #[serde(rename = "clientInfo")]
    client: Option<Client>,
}

#[derive(Deserialize)]
struct Client {
    name: String,
}

#[derive(Serialize)]
struct Forward<'a> {
    tool: &'a str,
    /// What the agent calls itself, so that Cargo can show who is there.
    who: Option<&'a str>,
    args: Option<&'a RawValue>,
}

/// Why a call did not reach the browser. Agents read these and can act on them.
#[derive(Debug)]
enum Trouble {
    Closed,
    Lost(io::Error),
}

impl fmt::Display for Trouble {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Closed => write!(
                f,
                "Cargo is not reachable. Ask the user to open Cargo and turn on \"Let AI apps use Cargo\" in Settings."
            ),
            Self::Lost(err) => write!(
                f,
                "The connection to Cargo broke ({err}). The last call may or may not have been carried out, so look at the page before repeating it."
            ),
        }
    }
}

struct Browser {
    path: PathBuf,
    stream: Option<BufReader<UnixStream>>,
    who: Option<String>,
}

impl Browser {
    fn new(path: PathBuf) -> Self {
        Self { path, stream: None, who: None }
    }

    fn connect(&mut self) -> Result<&mut BufReader<UnixStream>, Trouble> {
        // Cargo may have been restarted since the last call.
        if self.stream.as_ref().is_some_and(|s| is_dead(s.get_ref())) {
            self.stream = None;
        }
        match &mut self.stream {
            Some(stream) => Ok(stream),
            empty => {
                let stream = UnixStream::connect(&self.path).map_err(|_| Trouble::Closed)?;
                stream.set_read_timeout(Some(PATIENCE)).map_err(Trouble::Lost)?;
                Ok(empty.insert(BufReader::with_capacity(64 * 1024, stream)))
            }
        }
    }

    /// Sends one call and returns Cargo's answer, a line of JSON.
    fn call(&mut self, line: &[u8]) -> Result<String, Trouble> {
        let stream = self.connect()?;
        let result = (|| {
            stream.get_mut().write_all(line)?;
            let mut answer = String::new();
            match stream.read_line(&mut answer)? {
                0 => Err(io::ErrorKind::UnexpectedEof.into()),
                _ => Ok(answer),
            }
        })();
        result.map_err(|err| {
            self.stream = None;
            Trouble::Lost(err)
        })
    }
}

/// Whether the other end hung up. Cargo never speaks first, so anything other
/// than "nothing to read yet" means this connection is of no use.
fn is_dead(stream: &UnixStream) -> bool {
    if stream.set_nonblocking(true).is_err() {
        return true;
    }
    let quiet = matches!(io::Read::read(&mut &*stream, &mut [0u8; 1]), Err(err) if err.kind() == io::ErrorKind::WouldBlock);
    stream.set_nonblocking(false).is_err() || !quiet
}

fn socket() -> Option<PathBuf> {
    if let Some(path) = env::var_os("CARGO_BROWSER_SOCKET") {
        return Some(path.into());
    }
    let home = PathBuf::from(env::var_os("HOME")?);
    let data = if cfg!(target_os = "macos") {
        home.join("Library/Application Support")
    } else {
        env::var_os("XDG_CONFIG_HOME").map_or_else(|| home.join(".config"), PathBuf::from)
    };
    Some(data.join("Cargo/claude.sock"))
}

fn failure(message: &str) -> String {
    serde_json::json!({ "content": [{ "type": "text", "text": message }], "isError": true }).to_string()
}

fn welcome(browser: &mut Browser, params: Option<&RawValue>) -> String {
    let asked = params.and_then(|p| serde_json::from_str::<Hello>(p.get()).ok());
    let protocol = asked
        .as_ref()
        .and_then(|hello| PROTOCOLS.iter().find(|p| **p == hello.protocol))
        .copied()
        .unwrap_or(PROTOCOLS[0]);
    browser.who = asked.and_then(|hello| hello.client).map(|client| client.name);
    serde_json::json!({
        "protocolVersion": protocol,
        "capabilities": { "tools": {} },
        "serverInfo": { "name": "cargo", "title": "Cargo", "version": env!("CARGO_PKG_VERSION") },
        "instructions": "Cargo is the user's own browser, with their sign-ins. Be quick: open returns the page, act takes many steps at once and returns what changed, so there is rarely a need to read or take a screenshot in between."
    })
    .to_string()
}

/// The answer to one message: `Ok` holds a result, `Err` a protocol error.
fn answer(browser: &mut Browser, request: &Request) -> Result<String, (i32, String)> {
    match request.method.as_deref().unwrap_or_default() {
        "initialize" => Ok(welcome(browser, request.params)),
        "ping" => Ok("{}".into()),
        "tools/list" => Ok(format!("{{\"tools\":{}}}", TOOLS.replace('\n', " "))),
        "tools/call" => {
            let call: Call = request
                .params
                .and_then(|p| serde_json::from_str(p.get()).ok())
                .ok_or((-32602, "A tool call needs a name.".to_string()))?;
            let forward = Forward { tool: &call.name, who: browser.who.as_deref(), args: call.arguments };
            let mut line = serde_json::to_vec(&forward).map_err(|err| (-32603, err.to_string()))?;
            // JSON may contain line breaks between values, the socket may not.
            line.iter_mut().filter(|b| **b == b'\n' || **b == b'\r').for_each(|b| *b = b' ');
            line.push(b'\n');
            Ok(browser.call(&line).unwrap_or_else(|trouble| failure(&trouble.to_string())))
        }
        other => Err((-32601, format!("Unknown method {other}"))),
    }
}

fn main() -> io::Result<()> {
    let Some(path) = socket() else {
        eprintln!("cargo-mcp: HOME is not set");
        std::process::exit(1);
    };
    let mut browser = Browser::new(path);
    let mut out = io::stdout().lock();

    for line in io::stdin().lock().lines() {
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        let Ok(request) = serde_json::from_str::<Request>(&line) else {
            writeln!(out, r#"{{"jsonrpc":"2.0","id":null,"error":{{"code":-32700,"message":"Not a valid message"}}}}"#)?;
            out.flush()?;
            continue;
        };
        // Notifications get no answer.
        let Some(id) = request.id else { continue };
        let id = id.get();
        match answer(&mut browser, &request) {
            Ok(result) => writeln!(out, r#"{{"jsonrpc":"2.0","id":{id},"result":{}}}"#, result.trim_end())?,
            Err((code, message)) => writeln!(out, r#"{{"jsonrpc":"2.0","id":{id},"error":{}}}"#, serde_json::json!({ "code": code, "message": message }))?,
        }
        out.flush()?;
    }
    Ok(())
}
