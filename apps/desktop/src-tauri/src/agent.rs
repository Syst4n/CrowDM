//! Requests from local AI agents. `crowdm-host --mcp` speaks the Model Context
//! Protocol on stdio and relays each tool call here over the per-user pipe.
//! Agents can queue file and video downloads, follow them and read the
//! finished file path. The pipe only accepts local clients of this user.
use std::path::PathBuf;

use crowdm_engine::{JobId, JobSnapshot, JobSource, JobState, NewJob, ProbeRequest, SourceKind};
use crowdm_ipc::ToBrowser;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::state::AppState;

pub fn on_request(state: &AppState, conn: u64, id: String, request: Value) {
    let state = state.clone();
    tauri::async_runtime::spawn(async move {
        let reply = if !state.engine.settings().agents.enabled {
            Err("Agent access is turned off in CrowDM Settings → Agents (MCP).".to_string())
        } else {
            handle(&state, request).await
        };
        let msg = match reply {
            Ok(result) => ToBrowser::Agent { reply_to: id, ok: true, result, error: None },
            Err(e) => ToBrowser::Agent { reply_to: id, ok: false, result: Value::Null, error: Some(e) },
        };
        state.send(conn, &msg);
    });
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct Add {
    url: String,
    file_name: Option<String>,
    folder: Option<String>,
    video: Option<bool>,
    quality: Option<String>,
    referrer: Option<String>,
    headers: Vec<(String, String)>,
    start: Option<bool>,
}

fn arg<T: for<'a> Deserialize<'a>>(v: &Value) -> Result<T, String> {
    serde_json::from_value(v.clone()).map_err(|e| format!("Invalid arguments: {e}"))
}

fn job_id(v: &Value) -> Result<JobId, String> {
    v["id"]
        .as_str()
        .and_then(|s| s.parse().ok())
        .ok_or_else(|| "Provide the download id returned by download_file or download_video.".into())
}

async fn handle(state: &AppState, req: Value) -> Result<Value, String> {
    match req["op"].as_str().unwrap_or_default() {
        "info" => {
            let s = state.engine.settings();
            let folders: serde_json::Map<String, Value> =
                s.categories.iter().map(|c| (c.id.clone(), json!(s.dir_for_category(&c.id)))).collect();
            Ok(json!({
                "appVersion": env!("CARGO_PKG_VERSION"),
                "downloadRoot": s.download_root,
                "categoryFolders": folders,
                "queueRunning": state.engine.queue_running(),
            }))
        }
        "add" => add(state, arg(&req)?).await,
        "formats" => {
            let url = req["url"].as_str().ok_or("Provide a video page or stream url.")?.to_string();
            let info = state.engine.probe_media(ProbeRequest { url, ..Default::default() }).await.map_err(|e| e.to_string())?;
            Ok(json!({ "title": info.file_name, "options": info.media_options }))
        }
        "get" => {
            let id = job_id(&req)?;
            state.engine.job(id).map(|j| view(&j)).ok_or_else(|| "No download with that id. It may have been removed.".into())
        }
        "list" => {
            let wanted = req["state"].as_str().map(str::to_ascii_lowercase);
            let limit = req["limit"].as_u64().unwrap_or(50).clamp(1, 500) as usize;
            let mut jobs = state.engine.jobs();
            jobs.sort_by_key(|j| std::cmp::Reverse(j.job.created_at));
            let list: Vec<Value> = jobs
                .iter()
                .filter(|j| wanted.as_deref().is_none_or(|w| state_name(j.job.state) == w))
                .filter(|j| !req["agentOnly"].as_bool().unwrap_or(false) || j.job.source.kind == SourceKind::Agent)
                .take(limit)
                .map(view)
                .collect();
            Ok(json!({ "downloads": list }))
        }
        "pause" => {
            state.engine.pause(job_id(&req)?).map_err(|e| e.to_string())?;
            Ok(json!({ "paused": true }))
        }
        "resume" => {
            state.engine.start(job_id(&req)?).map_err(|e| e.to_string())?;
            Ok(json!({ "resumed": true }))
        }
        "cancel" => {
            let id = job_id(&req)?;
            let delete = req["deleteFiles"].as_bool().unwrap_or(false);
            crate::commands::remove_many(state, vec![id], delete).await?;
            Ok(json!({ "removed": true, "filesDeleted": delete }))
        }
        other => Err(format!("Unknown agent operation \"{other}\".")),
    }
}

async fn add(state: &AppState, a: Add) -> Result<Value, String> {
    let url = a.url.trim().to_string();
    if url.is_empty() {
        return Err("Provide a url.".into());
    }
    let dir = match a.folder.as_deref().map(str::trim).filter(|f| !f.is_empty()) {
        Some(f) if PathBuf::from(f).is_absolute() => Some(PathBuf::from(f)),
        Some(_) => return Err("folder must be an absolute path, for example C:\\Users\\me\\Downloads.".into()),
        None => None,
    };
    let source = JobSource { kind: SourceKind::Agent, page_url: None, browser: Some("agent".into()) };
    let video = a.video.unwrap_or_else(|| crowdm_engine::media::is_media_url(&url));
    let start = a.start.unwrap_or(true);
    let id = if video {
        let info = state
            .engine
            .probe_media(ProbeRequest { url: url.clone(), referrer: a.referrer.clone(), headers: a.headers.clone(), ..Default::default() })
            .await
            .map_err(|e| e.to_string())?;
        let format = pick_format(&info.media_options, a.quality.as_deref());
        let mut chosen = info.clone();
        crowdm_engine::media::select_output(&mut chosen, &format, &state.engine.settings());
        let file_name = match a.file_name.filter(|n| !n.trim().is_empty()) {
            // Keep the container extension the format produces.
            Some(n) => {
                let ext = std::path::Path::new(&chosen.file_name).extension().map(|e| e.to_string_lossy().into_owned()).unwrap_or_default();
                let stem = std::path::Path::new(&n).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or(n);
                format!("{stem}.{ext}")
            }
            None => chosen.file_name.clone(),
        };
        state
            .engine
            .add(NewJob {
                media_download: true,
                media_format: Some(format),
                url,
                referrer: a.referrer,
                headers: a.headers,
                file_name: Some(file_name),
                dir: dir.or(Some(chosen.dir.clone())),
                category: Some(chosen.category.clone()),
                start,
                source,
                size_hint: chosen.size,
                mime_hint: chosen.mime.clone(),
                ..Default::default()
            })
            .map_err(|e| e.to_string())?
    } else {
        state
            .engine
            .add(NewJob {
                url,
                referrer: a.referrer,
                headers: a.headers,
                file_name: a.file_name.filter(|n| !n.trim().is_empty()),
                dir,
                start,
                source,
                ..Default::default()
            })
            .map_err(|e| e.to_string())?
    };
    state.engine.job(id).map(|j| view(&j)).ok_or_else(|| "The download was added but could not be read back.".into())
}

/// Maps "best", "1080", "720p", "audio"/"mp3" or "mp4" to a menu format.
fn pick_format(options: &[crowdm_engine::media::MediaOption], quality: Option<&str>) -> String {
    let q = quality.unwrap_or("best").trim().to_ascii_lowercase();
    let mp4 = q.contains("mp4");
    let find = |pred: &dyn Fn(&crowdm_engine::media::MediaOption) -> bool| options.iter().find(|o| pred(o)).map(|o| o.format.clone());
    if q.contains("audio") || q.contains("mp3") {
        if let Some(f) = find(&|o| o.container == "mp3") {
            return f;
        }
    }
    let digits: String = q.chars().filter(char::is_ascii_digit).collect();
    if let Ok(h) = digits.parse::<u64>() {
        // The exact height, or the closest lower one.
        let mut fitting: Vec<_> = options.iter().filter(|o| o.height.is_some_and(|x| x <= h) && (o.container == "mp4") == mp4).collect();
        fitting.sort_by_key(|o| std::cmp::Reverse(o.height));
        if let Some(o) = fitting.first() {
            return o.format.clone();
        }
    }
    find(&|o| o.height.is_none() && o.container == if mp4 { "mp4" } else { "mkv" }).unwrap_or_else(|| "bv*+ba/b".into())
}

fn state_name(s: JobState) -> &'static str {
    match s {
        JobState::Queued => "queued",
        JobState::Downloading => "downloading",
        JobState::Paused => "paused",
        JobState::Completed => "completed",
        JobState::Failed => "failed",
    }
}

fn view(j: &JobSnapshot) -> Value {
    let job = &j.job;
    let progress = job.size.filter(|s| *s > 0).map(|s| ((job.downloaded as f64 / s as f64) * 1000.0).round() / 10.0);
    json!({
        "id": job.id,
        "url": job.url,
        "fileName": job.file_name,
        "folder": job.dir,
        "path": job.target_path(),
        "fileExists": job.state == JobState::Completed && job.target_path().exists(),
        "state": state_name(job.state),
        "video": job.media_download,
        "downloadedBytes": job.downloaded,
        "sizeBytes": job.size,
        "progressPercent": if job.state == JobState::Completed { Some(100.0) } else { progress },
        "speedBytesPerSecond": j.speed,
        "etaSeconds": j.eta,
        "phase": j.phase,
        "error": job.error.as_ref().map(|e| &e.message),
        "source": job.source.kind,
        "package": job.package,
        "createdAt": job.created_at,
        "completedAt": job.completed_at,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crowdm_engine::media::MediaOption;
    fn o(format: &str, h: Option<u64>, c: &str) -> MediaOption {
        MediaOption { format: format.into(), label: String::new(), height: h, container: c.into(), size: None }
    }
    #[test]
    fn quality_words_pick_matching_formats() {
        let opts = vec![
            o("best", None, "mkv"),
            o("h1080", Some(1080), "mkv"),
            o("h720", Some(720), "mkv"),
            o("mp4best", None, "mp4"),
            o("mp4-720", Some(720), "mp4"),
            o("mp3", None, "mp3"),
        ];
        assert_eq!(pick_format(&opts, None), "best");
        assert_eq!(pick_format(&opts, Some("1080p")), "h1080");
        assert_eq!(pick_format(&opts, Some("900")), "h720");
        assert_eq!(pick_format(&opts, Some("720p mp4")), "mp4-720");
        assert_eq!(pick_format(&opts, Some("mp4")), "mp4best");
        assert_eq!(pick_format(&opts, Some("audio")), "mp3");
    }
}
