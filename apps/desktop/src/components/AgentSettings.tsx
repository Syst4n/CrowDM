import { useEffect, useState } from "react";
import { api, type Settings } from "../lib/api";

type P = { s: Settings; save: (p: Partial<Settings>) => void };

/** Settings → Agents (MCP): turn agent access on or off and copy the config. */
export function AgentSettings({ s, save }: P) {
  const [host, setHost] = useState("");
  const [copied, setCopied] = useState("");
  useEffect(() => { void api.appInfo().then((i) => setHost(i.hostPath)); }, []);
  const config = JSON.stringify({ mcpServers: { crowdm: { command: host, args: ["--mcp"] } } }, null, 2);
  const cli = `claude mcp add crowdm --scope user -- "${host}" --mcp`;
  const copy = (text: string, what: string) => void navigator.clipboard.writeText(text).then(() => { setCopied(what); window.setTimeout(() => setCopied(""), 1800); });
  return (
    <section>
      <h2>Agents (MCP)</h2>
      <label className="check">
        <input type="checkbox" checked={s.agents.enabled} onChange={(e) => save({ agents: { ...s.agents, enabled: e.target.checked } })} />
        <span>
          <div className="title">Let AI agents on this PC control CrowDM</div>
          <div className="hint">Agents connected through CrowDM's MCP server can queue file and video downloads, check progress, pause, cancel and read where each finished file is saved. Only programs running under your Windows account can connect.</div>
        </span>
      </label>
      <div className="field">
        <label htmlFor="mcp-json">MCP server configuration (Claude Desktop, Cursor and other MCP clients)</label>
        <textarea id="mcp-json" className="input mono" rows={8} readOnly value={config} onFocus={(e) => e.currentTarget.select()} />
        <div className="buttons"><button className="btn" onClick={() => copy(config, "config")}>{copied === "config" ? "Copied" : "Copy configuration"}</button></div>
      </div>
      <div className="field">
        <label htmlFor="mcp-cli">Claude Code</label>
        <input id="mcp-cli" className="input mono" readOnly value={cli} onFocus={(e) => e.currentTarget.select()} />
        <div className="buttons"><button className="btn" onClick={() => copy(cli, "cli")}>{copied === "cli" ? "Copied" : "Copy command"}</button></div>
      </div>
      <p className="hint">Tools: download_file, download_video, list_video_formats, get_download, wait_for_download, list_downloads, pause_download, resume_download, cancel_download and crowdm_status. The server starts CrowDM in the background when it is not running. Agent downloads are labelled “Added by an AI agent” in the details pane.</p>
    </section>
  );
}
