//! `crowdm-host --mcp`: a Model Context Protocol server on stdio that lets AI
//! agents queue downloads in CrowDM, follow them and read the finished path.
//! Each tool call becomes an `agent` message on the app's per-user pipe; the
//! app is started in the background when it is not running.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{json, Map, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, WriteHalf};
use tokio::net::windows::named_pipe::NamedPipeClient;
use tokio::sync::oneshot;

use crate::{log, win};

const PROTOCOL: &str = "2025-06-18";

type Waiters = Arc<Mutex<HashMap<String, oneshot::Sender<Value>>>>;

struct App {
    writer: tokio::sync::Mutex<Option<WriteHalf<NamedPipeClient>>>,
    waiters: Waiters,
    next: AtomicU64,
}

impl App {
    async fn ensure(&self) -> Result<(), String> {
        let mut w = self.writer.lock().await;
        if w.is_some() {
            return Ok(());
        }
        let pipe = win::connect(Duration::from_secs(25)).await.ok_or("CrowDM is not running and could not be started.")?;
        let (read, write) = tokio::io::split(pipe);
        *w = Some(write);
        let waiters = self.waiters.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(read).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
                let Some(reply) = v["replyTo"].as_str() else { continue };
                if let Some(tx) = waiters.lock().unwrap().remove(reply) {
                    let _ = tx.send(v);
                }
            }
            // Pipe closed: fail every waiting call; the next call reconnects.
            waiters.lock().unwrap().clear();
        });
        Ok(())
    }

    async fn call(&self, request: Value) -> Result<Value, String> {
        for attempt in 0..2 {
            self.ensure().await?;
            let id = format!("agent-{}-{}", std::process::id(), self.next.fetch_add(1, Ordering::Relaxed));
            let (tx, rx) = oneshot::channel();
            self.waiters.lock().unwrap().insert(id.clone(), tx);
            let mut line = json!({ "type": "agent", "id": id, "request": request }).to_string();
            line.push('\n');
            let sent = {
                let mut w = self.writer.lock().await;
                match w.as_mut() {
                    Some(pipe) => pipe.write_all(line.as_bytes()).await.is_ok(),
                    None => false,
                }
            };
            if sent {
                match tokio::time::timeout(Duration::from_secs(150), rx).await {
                    Ok(Ok(v)) => {
                        if v["type"] == "agent" && v["ok"] == true {
                            return Ok(v["result"].clone());
                        }
                        return Err(v["error"].as_str().or(v["message"].as_str()).unwrap_or("CrowDM rejected the request.").to_string());
                    }
                    Ok(Err(_)) => {}
                    Err(_) => {
                        self.waiters.lock().unwrap().remove(&id);
                        return Err("CrowDM did not answer in time.".into());
                    }
                }
            }
            self.waiters.lock().unwrap().remove(&id);
            *self.writer.lock().await = None;
            if attempt == 1 {
                break;
            }
        }
        Err("Lost the connection to CrowDM.".into())
    }
}

fn tools() -> Value {
    let id = json!({ "type": "string", "description": "Download id returned by download_file, download_video or list_downloads." });
    json!([
        {
            "name": "crowdm_status",
            "title": "CrowDM status",
            "description": "Shows the CrowDM version, the download root folder, the folder used for each file category and whether the queue is running.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "download_file",
            "title": "Download a file",
            "description": "Queues a direct HTTP or HTTPS file download (or a magnet/.torrent link) in CrowDM and returns the download record, including its id and the full path the file will have when finished. Use wait_for_download to block until it completes.",
            "inputSchema": { "type": "object", "required": ["url"], "properties": {
                "url": { "type": "string", "description": "Direct file URL." },
                "file_name": { "type": "string", "description": "Optional file name. Defaults to the server's name." },
                "folder": { "type": "string", "description": "Optional absolute folder. Defaults to CrowDM's category folder." },
                "referrer": { "type": "string" },
                "headers": { "type": "object", "additionalProperties": { "type": "string" }, "description": "Optional request headers such as Cookie or Authorization." },
                "start": { "type": "boolean", "description": "Start now (default true) or only add to the queue." }
            } }
        },
        {
            "name": "download_video",
            "title": "Download a video",
            "description": "Downloads a non-DRM video (YouTube and other watch pages, HLS .m3u8 or DASH .mpd streams, direct video files) with CrowDM's video tools, merging video and audio. quality accepts best (default), a height such as 1080p or 720p, mp4 (or e.g. 720p mp4) for MP4 output, or audio for an MP3.",
            "inputSchema": { "type": "object", "required": ["url"], "properties": {
                "url": { "type": "string", "description": "Video page, stream manifest or file URL." },
                "quality": { "type": "string", "description": "best | 2160p | 1440p | 1080p | 720p | 480p | 360p | mp4 | audio" },
                "file_name": { "type": "string", "description": "Optional name; the extension follows the output format." },
                "folder": { "type": "string", "description": "Optional absolute folder. Defaults to Videos (or Audio for MP3)." },
                "start": { "type": "boolean" }
            } }
        },
        {
            "name": "list_video_formats",
            "title": "List video qualities",
            "description": "Lists the qualities CrowDM can download for a video URL, with estimated sizes.",
            "inputSchema": { "type": "object", "required": ["url"], "properties": { "url": { "type": "string" } } }
        },
        {
            "name": "get_download",
            "title": "Get a download",
            "description": "Returns one download: state (queued, downloading, paused, completed, failed), progress, speed, error and the full file path.",
            "inputSchema": { "type": "object", "required": ["id"], "properties": { "id": id } }
        },
        {
            "name": "wait_for_download",
            "title": "Wait for a download",
            "description": "Waits until a download completes, fails or is paused, or until timeout_seconds pass, then returns it. When state is completed, path is the finished file on disk.",
            "inputSchema": { "type": "object", "required": ["id"], "properties": {
                "id": id,
                "timeout_seconds": { "type": "number", "description": "Default 300, at most 3600." }
            } }
        },
        {
            "name": "list_downloads",
            "title": "List downloads",
            "description": "Lists recent downloads, newest first.",
            "inputSchema": { "type": "object", "properties": {
                "state": { "type": "string", "enum": ["queued", "downloading", "paused", "completed", "failed"] },
                "limit": { "type": "number", "description": "Default 50, at most 500." },
                "agent_only": { "type": "boolean", "description": "Only downloads queued by agents." }
            } }
        },
        {
            "name": "pause_download",
            "title": "Pause a download",
            "description": "Pauses a running or queued download.",
            "inputSchema": { "type": "object", "required": ["id"], "properties": { "id": id } }
        },
        {
            "name": "resume_download",
            "title": "Resume a download",
            "description": "Starts or resumes a paused, queued or failed download.",
            "inputSchema": { "type": "object", "required": ["id"], "properties": { "id": id } }
        },
        {
            "name": "cancel_download",
            "title": "Cancel a download",
            "description": "Stops a download and removes it from CrowDM. Partial data is always deleted. With delete_files true, a completed file is moved to the Recycle Bin.",
            "inputSchema": { "type": "object", "required": ["id"], "properties": { "id": id, "delete_files": { "type": "boolean" } } }
        }
    ])
}

fn s(args: &Map<String, Value>, key: &str) -> Value {
    args.get(key).cloned().unwrap_or(Value::Null)
}

fn headers(args: &Map<String, Value>) -> Value {
    let list: Vec<Value> = args
        .get("headers")
        .and_then(Value::as_object)
        .map(|h| h.iter().filter_map(|(k, v)| v.as_str().map(|v| json!([k, v]))).collect())
        .unwrap_or_default();
    Value::Array(list)
}

async fn tool(app: &App, name: &str, args: Map<String, Value>) -> Result<Value, String> {
    match name {
        "crowdm_status" => app.call(json!({ "op": "info" })).await,
        "download_file" | "download_video" => {
            app.call(json!({
                "op": "add",
                "url": s(&args, "url"),
                "fileName": s(&args, "file_name"),
                "folder": s(&args, "folder"),
                "referrer": s(&args, "referrer"),
                "headers": headers(&args),
                "start": s(&args, "start"),
                "video": name == "download_video",
                "quality": s(&args, "quality"),
            }))
            .await
        }
        "list_video_formats" => app.call(json!({ "op": "formats", "url": s(&args, "url") })).await,
        "get_download" => app.call(json!({ "op": "get", "id": s(&args, "id") })).await,
        "list_downloads" => {
            app.call(json!({ "op": "list", "state": s(&args, "state"), "limit": s(&args, "limit"), "agentOnly": s(&args, "agent_only") }))
                .await
        }
        "pause_download" => app.call(json!({ "op": "pause", "id": s(&args, "id") })).await,
        "resume_download" => app.call(json!({ "op": "resume", "id": s(&args, "id") })).await,
        "cancel_download" => app.call(json!({ "op": "cancel", "id": s(&args, "id"), "deleteFiles": s(&args, "delete_files") })).await,
        "wait_for_download" => {
            let timeout = args.get("timeout_seconds").and_then(Value::as_f64).unwrap_or(300.0).clamp(1.0, 3600.0);
            let deadline = tokio::time::Instant::now() + Duration::from_secs_f64(timeout);
            loop {
                let job = app.call(json!({ "op": "get", "id": s(&args, "id") })).await?;
                let state = job["state"].as_str().unwrap_or_default().to_string();
                if matches!(state.as_str(), "completed" | "failed" | "paused") || tokio::time::Instant::now() >= deadline {
                    let mut job = job;
                    job["timedOut"] = json!(!matches!(state.as_str(), "completed" | "failed" | "paused"));
                    return Ok(job);
                }
                tokio::time::sleep(Duration::from_secs(1)).await;
            }
        }
        _ => Err(format!("Unknown tool {name}.")),
    }
}

async fn respond(out: &tokio::sync::Mutex<tokio::io::Stdout>, v: Value) {
    let mut line = v.to_string();
    line.push('\n');
    let mut o = out.lock().await;
    let _ = o.write_all(line.as_bytes()).await;
    let _ = o.flush().await;
}

async fn handle(app: Arc<App>, out: Arc<tokio::sync::Mutex<tokio::io::Stdout>>, msg: Value) {
    let Some(id) = msg.get("id").cloned() else { return }; // Notifications need no answer.
    let method = msg["method"].as_str().unwrap_or_default();
    let reply = match method {
        "initialize" => {
            let requested = msg["params"]["protocolVersion"].as_str().unwrap_or(PROTOCOL);
            let version = if ["2024-11-05", "2025-03-26", "2025-06-18"].contains(&requested) { requested } else { PROTOCOL };
            Ok(json!({
                "protocolVersion": version,
                "capabilities": { "tools": { "listChanged": false } },
                "serverInfo": { "name": "crowdm", "title": "CrowDM download manager", "version": env!("CARGO_PKG_VERSION") },
                "instructions": "Use download_file for direct files and download_video for video pages or streams. Both return an id and the path the file will have. Call wait_for_download with that id; when state is completed the file is at path."
            }))
        }
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools() })),
        "tools/call" => {
            let name = msg["params"]["name"].as_str().unwrap_or_default().to_string();
            let args = msg["params"]["arguments"].as_object().cloned().unwrap_or_default();
            Ok(match tool(&app, &name, args).await {
                Ok(v) => json!({
                    "content": [{ "type": "text", "text": serde_json::to_string_pretty(&v).unwrap_or_default() }],
                    "structuredContent": if v.is_object() { v.clone() } else { json!({ "result": v }) },
                    "isError": false
                }),
                Err(e) => json!({ "content": [{ "type": "text", "text": e }], "isError": true }),
            })
        }
        _ => Err(json!({ "code": -32601, "message": format!("Method not found: {method}") })),
    };
    let body = match reply {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err(error) => json!({ "jsonrpc": "2.0", "id": id, "error": error }),
    };
    respond(&out, body).await;
}

pub async fn run() {
    log("MCP server started");
    let app = Arc::new(App { writer: tokio::sync::Mutex::new(None), waiters: Arc::default(), next: AtomicU64::new(1) });
    let out = Arc::new(tokio::sync::Mutex::new(tokio::io::stdout()));
    let mut lines = BufReader::new(tokio::io::stdin()).lines();
    while let Ok(Some(line)) = lines.next_line().await {
        if line.trim().is_empty() {
            continue;
        }
        match serde_json::from_str::<Value>(&line) {
            Ok(Value::Array(batch)) => {
                for m in batch {
                    tokio::spawn(handle(app.clone(), out.clone(), m));
                }
            }
            Ok(m) => {
                tokio::spawn(handle(app.clone(), out.clone(), m));
            }
            Err(e) => respond(&out, json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": e.to_string() } })).await,
        }
    }
    log("MCP server exiting");
}
