// End-to-end check of the agent MCP server (crowdm-host.exe --mcp) against a
// release build, using an isolated CrowDM test instance. It
// queues a local file, waits for it, reads the finished path and removes it.
// Usage: node tools/e2e/mcp.mjs   (after building target/release)
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, existsSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = mkdtempSync(join(tmpdir(), "crowdm-mcp-"));
const body = Buffer.alloc(3 * 1024 * 1024 + 17, 7);
const server = createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": body.length, "Content-Disposition": 'attachment; filename="agent-sample.bin"' });
  res.end(req.method === "HEAD" ? undefined : body);
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const url = `http://127.0.0.1:${server.address().port}/agent-sample.bin`;

const env = { ...process.env, CROWDM_DATA_DIR: join(out, "data"), CROWDM_TEST_INSTANCE: `mcp-${process.pid}` };
// Start the test instance ourselves so only it is stopped afterwards.
const app = spawn(join(root, "target/release/CrowDM.exe"), ["--background"], { env, stdio: "ignore" });
const mcp = spawn(join(root, "target/release/crowdm-host.exe"), ["--mcp"], { env, stdio: ["pipe", "pipe", "inherit"] });
const pending = new Map();
createInterface({ input: mcp.stdout }).on("line", (line) => { const m = JSON.parse(line); pending.get(m.id)?.(m); pending.delete(m.id); });
let next = 1;
const rpc = (method, params) => new Promise((resolve, reject) => {
  const id = next++;
  const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 60000);
  pending.set(id, (m) => { clearTimeout(timer); m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result); });
  mcp.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
});
const call = async (name, args = {}) => { const r = await rpc("tools/call", { name, arguments: args }); if (r.isError) throw new Error(`${name}: ${r.content[0].text}`); return r.structuredContent; };
let checks = 0;
const ok = (cond, what) => { if (!cond) throw new Error(`FAILED: ${what}`); checks++; console.log(`ok - ${what}`); };

try {
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } });
  ok(init.serverInfo.name === "crowdm", "initialize names the server");
  mcp.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  const { tools } = await rpc("tools/list", {});
  ok(["download_file", "download_video", "wait_for_download", "cancel_download"].every((t) => tools.some((x) => x.name === t)), "tools are listed");
  const status = await call("crowdm_status");
  ok(typeof status.downloadRoot === "string", "status starts the app and reports folders");
  const folder = join(out, "files");
  const added = await call("download_file", { url, folder });
  ok(added.id && added.source === "agent", "download_file queues an agent download");
  const done = await call("wait_for_download", { id: added.id, timeout_seconds: 60 });
  ok(done.state === "completed" && done.fileExists, "wait_for_download returns the completed download");
  ok(existsSync(done.path) && statSync(done.path).size === body.length, "the finished path holds the whole file");
  const listed = await call("list_downloads", { agent_only: true });
  ok(listed.downloads.some((d) => d.id === added.id), "list_downloads includes it");
  const bad = await rpc("tools/call", { name: "download_file", arguments: { url, folder: "relative\\dir" } });
  ok(bad.isError, "a relative folder is rejected");
  await call("cancel_download", { id: added.id, delete_files: true });
  ok(!existsSync(done.path), "cancel_download with delete_files removes the file");
  const gone = await rpc("tools/call", { name: "get_download", arguments: { id: added.id } });
  ok(gone.isError, "the removed download is gone");
  if (process.env.CROWDM_MEDIA_TESTS === "1") {
    // Real network media: a public W3C sample through yt-dlp and FFmpeg.
    const video = "https://media.w3.org/2010/05/sintel/trailer.mp4";
    const formats = await call("list_video_formats", { url: video });
    ok(formats.options.some((o) => o.container === "mp3"), "list_video_formats offers qualities");
    const audio = await call("download_video", { url: video, quality: "audio", folder: join(out, "media") });
    const mp3 = await call("wait_for_download", { id: audio.id, timeout_seconds: 240 });
    ok(mp3.state === "completed" && mp3.path.endsWith(".mp3") && statSync(mp3.path).size > 100000, "download_video saves an MP3 at the reported path");
    const mp4 = await call("download_video", { url: video, quality: "mp4", file_name: "sintel", folder: join(out, "media") });
    const done4 = await call("wait_for_download", { id: mp4.id, timeout_seconds: 240 });
    ok(done4.state === "completed" && done4.path.endsWith("sintel.mp4") && existsSync(done4.path), "download_video saves an MP4 with the requested name");
  }
  console.log(`\n${checks} checks passed`);
} finally {
  mcp.kill();
  server.close();
  try { execFileSync("taskkill", ["/F", "/T", "/PID", String(app.pid)], { stdio: "ignore" }); } catch { /* already gone */ }
  setTimeout(() => { try { rmSync(out, { recursive: true, force: true }); } catch { /* files may still be locked */ } process.exit(process.exitCode ?? 0); }, 500);
}
