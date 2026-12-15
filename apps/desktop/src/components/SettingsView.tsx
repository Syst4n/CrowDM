import { useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Plus, X } from "@phosphor-icons/react";
import { api, errorText, type BrowserStatus, type Settings, type AppInfo } from "../lib/api";
import { useStore, type SettingsSection } from "../lib/store";
import * as fmt from "../lib/format";
import { Logo } from "./Logo";
import { Select } from "./Select";
import { AgentSettings } from "./AgentSettings";
import { effectiveAppearance, paletteStyle, themes } from "../lib/appearance";
import type { ColorMode, Palette } from "../lib/api";

// Serialize settings writes, including writes that finish after navigating to
// another section. A slower response must not restore an older palette/root.
let saves: Promise<unknown> = Promise.resolve();
let saveRevision = 0;

type Section = SettingsSection;
const SECTIONS: [Section, string][] = [
  ["general", "General"],
  ["appearance", "Appearance"],
  ["folders", "Folders and categories"],
  ["connections", "Connections"],
  ["browsers", "Browsers"],
  ["torrents", "Torrents"],
  ["batch", "Batch downloads"],
  ["agents", "Agents (MCP)"],
  ["queue", "Queue and schedule"],
  ["about", "About"],
];

export function SettingsView() {
  const settings = useStore((s) => s.settings);
  const showToast = useStore((s) => s.showToast);
  const section = useStore(s => s.settingsSection);
  const setSection = (settingsSection: Section) => useStore.setState({settingsSection});

  if (!settings) return null;
  const save = (patch: Partial<Settings>) => {
    const next = { ...useStore.getState().settings!, ...patch };
    const revision = ++saveRevision;
    useStore.getState().setSettings(next);
    saves = saves.catch(() => {}).then(() => api.saveSettings(next)).then((saved) => {
      if (revision === saveRevision) useStore.getState().setSettings(saved);
    }).catch(async (e) => {
      if (revision === saveRevision) {
        const actual = await api.getSettings().catch(() => settings);
        if (revision === saveRevision) useStore.getState().setSettings(actual);
      }
      showToast(errorText(e), "error");
    });
  };

  return (
    <div className="settings">
      <nav className="settings-nav" aria-label="Settings sections">
        {SECTIONS.map(([id, label]) => (
          <button key={id} className={`nav-item ${section === id ? "active" : ""}`} onClick={() => setSection(id)}>
            {label}
          </button>
        ))}
      </nav>
      <div className="settings-body">
        {section === "general" && <General s={settings} save={save} />}
        {section === "appearance" && <Appearance s={settings} save={save} />}
        {section === "folders" && <Folders s={settings} save={save} />}
        {section === "connections" && <Connections s={settings} save={save} />}
        {section === "browsers" && <Browsers s={settings} save={save} />}
        {section === "torrents" && <Torrents s={settings} save={save} />}
        {section === "batch" && <BatchSettings s={settings} save={save} />}
        {section === "agents" && <AgentSettings s={settings} save={save} />}
        {section === "queue" && <QueueSettings s={settings} save={save} />}
        {section === "about" && <About />}
      </div>
    </div>
  );
}

type P = { s: Settings; save: (p: Partial<Settings>) => void };

function BatchSettings({s,save}:P){
  const change=(patch:Partial<Settings["batch"]>)=>save({batch:{...s.batch,...patch}});
  return <section><h2>Batch downloads</h2><Check checked={s.batch.monitorClipboard} onChange={v=>change({monitorClipboard:v})} title="Collect copied links automatically" hint="While CrowDM is running, watch clipboard text for links and add them quietly to Link Grabber. Downloads start only after you review and add them. Clipboard text stays on this PC; checking contacts the linked sites."/><Check checked={s.batch.groupParts} onChange={v=>change({groupParts:v})} title="Group related parts into package folders" hint="Names such as Archive.part01.rar and Archive.part02.rar share a folder. Rename or combine packages in Link Grabber before adding them."/><Check checked={s.batch.skipDuplicates} onChange={v=>change({skipDuplicates:v})} title="Skip links already in downloads"/><Check checked={s.batch.quietNotifications} onChange={v=>change({quietNotifications:v})} title="Notify once per package" hint="Suppress individual part notifications. Report the package result when all files finish or fail."/><div className="grid-2"><div className="field"><label htmlFor="batch-checks">Simultaneous link checks</label><input id="batch-checks" className="input" type="number" min={1} max={8} value={s.batch.checkConcurrency} onChange={e=>{if(e.target.value)change({checkConcurrency:Number(e.target.value)});}}/></div><div className="field"><label htmlFor="batch-limit">Maximum links in inbox</label><input id="batch-limit" className="input" type="number" min={10} max={1000} value={s.batch.maxLinks} onChange={e=>{if(e.target.value)change({maxLinks:Number(e.target.value)});}}/></div></div><p className="hint">Batch downloads use the shared queue, connection budget, retries, speed limit and schedule. Set simultaneous downloads in Queue and schedule. Archive parts are kept together; automatic extraction and passwords are not supported yet.</p></section>;
}

function Check({ checked, onChange, title, hint }: { checked: boolean; onChange: (v: boolean) => void; title: string; hint?: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <div className="title">{title}</div>
        {hint && <div className="hint">{hint}</div>}
      </span>
    </label>
  );
}

function General({ s, save }: P) {
  return (
    <section>
      <h2>General</h2>
      <Check checked={s.startWithWindows} onChange={(v) => save({ startWithWindows: v })} title="Launch at startup" hint="Start CrowDM quietly in the notification area when you sign in to Windows." />
      <Check checked={s.interception.skipWebPages} onChange={(v) => save({ interception: { ...s.interception, skipWebPages: v } })} title="Do not download web pages" hint="Leave HTML downloads in the browser. Video buttons resolve the media instead of saving the watch page." />
      <Check checked={s.closeToTray} onChange={(v) => save({ closeToTray: v })} title="Keep running in the notification area when the window is closed" hint="Needed to catch browser downloads while the window is closed." />
      <Check checked={s.startMinimized} onChange={(v) => save({ startMinimized: v })} title="Start without opening the window" />
      <Check checked={s.confirmCaptured} onChange={(v) => save({ confirmCaptured: v })} title="Ask before starting a download from the browser" hint="Turn off to start caught downloads right away with the default folder." />
      <Check checked={s.notifyOnComplete} onChange={(v) => save({ notifyOnComplete: v })} title="Show a notification when a download finishes" hint="Click the notification to open the file location." />
      <div><button className="btn" onClick={()=>void api.testNotification().catch(e=>useStore.getState().showToast(errorText(e),"error"))}>Test CrowDM notification</button></div>
      <Check checked={s.resumeOnStartup} onChange={(v) => save({ resumeOnStartup: v })} title="Continue unfinished downloads when CrowDM starts" />
      <Check
        checked={s.prewarmDialog}
        onChange={(v) => save({ prewarmDialog: v })}
        title="Keep the download dialog loaded at all times"
        hint="The dialog then appears in about 30 ms even after a quiet period, instead of about half a second, but CrowDM uses about 150 MB more memory while idle."
      />
      <h3>Power management</h3>
      <Check checked={s.power.preventSleepActive} onChange={(v) => save({ power: { ...s.power, preventSleepActive: v } })} title="Avoid sleep mode if there is an active download" />
      <Check checked={s.power.preventSleepScheduled} onChange={(v) => save({ power: { ...s.power, preventSleepScheduled: v } })} title="Avoid sleep mode if there is a scheduled download" hint="Keeps Windows awake while scheduled downloads are waiting. It cannot wake a PC that is already asleep." />
      <Check checked={s.power.allowSleepResumable} onChange={(v) => save({ power: { ...s.power, allowSleepResumable: v } })} title="Allow sleep mode if downloads can be resumed later" hint="Overrides the active-download rule when every active download supports resume." />
      <p className="hint">Torrents share pieces while downloading, so the active-download sleep rule applies. Sharing stops when a torrent completes.</p>
    </section>
  );
}

function Appearance({ s, save }: P) {
  const appearance = effectiveAppearance(s);
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  const [systemReduced, setSystemReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [preview, setPreview] = useState(0);
  useEffect(() => {
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { setSystemDark(dark.matches); setSystemReduced(reduced.matches); };
    dark.addEventListener("change", update); reduced.addEventListener("change", update);
    return () => { dark.removeEventListener("change", update); reduced.removeEventListener("change", update); };
  }, []);
  const resolved = appearance.mode === "system" ? systemDark ? "dark" : "light" : appearance.mode;
  return <section>
    <h2>Appearance</h2>
    <div className="field"><label>Color mode</label>
      <div className="mode-picker" role="group" aria-label="Color mode">
        {([["system", "Match Windows"], ["light", "Light"], ["dark", "Dark"]] as [ColorMode, string][]).map(([mode, label]) =>
          <button type="button" key={mode} className={appearance.mode === mode ? "chosen" : ""} aria-pressed={appearance.mode === mode}
            onClick={() => save({ appearance: { ...appearance, mode } })}>{label}</button>)}
      </div>
    </div>
    <p className="hint">Choose a color palette for your {resolved} appearance. Logos, menus and browser controls follow the same colors.</p>
    <div className="theme-grid" role="group" aria-label="Color palette">
      {(Object.entries(themes) as [Palette, (typeof themes)[Palette]][]).map(([palette, theme]) => <button key={palette} type="button"
        className={`theme-card ${appearance.palette === palette ? "chosen" : ""}`} style={paletteStyle(palette, palette === "oled" ? "dark" : resolved)}
        aria-label={`${theme.name} palette`} aria-pressed={appearance.palette === palette}
        onClick={() => save({ appearance: { ...appearance, palette, ...(palette === "oled" ? { mode: "dark" as const } : {}) } })}>
        <div className="theme-preview"><Logo size={40} /><div><i /><i /><i /></div><span /></div>
        <strong>{theme.name}</strong><small>{theme.description}</small>
      </button>)}
    </div>
    <h3>Motion</h3>
    <Check checked={s.animations !== false} onChange={(animations) => save({ animations })} title="Subtle animations" hint="Gentle theme fades, menu entrances, hover feedback and progress transitions." />
    <Check checked={s.respectReducedMotion !== false} onChange={(respectReducedMotion) => save({ respectReducedMotion })} title="Follow Windows reduced-motion preference" hint={systemReduced ? "Windows currently requests reduced motion. Animations stay still while this option is enabled." : "Automatically reduce movement when Windows requests it."} />
    <div key={preview} className={`motion-sample ${preview > 0 ? "playing" : ""}`} aria-hidden><Logo size={34} /><div><span /></div></div>
    <button className="btn" disabled={!s.animations || systemReduced && s.respectReducedMotion !== false} onClick={() => setPreview((n) => n + 1)}>Preview motion</button>
  </section>;
}

function Folders({ s, save }: P) {
  const [cats, setCats] = useState(s.categories);
  useEffect(() => setCats(s.categories), [s.categories]);
  const pick = async () => {
    const dir = await openDialog({ directory: true, defaultPath: s.downloadRoot, title: "Choose the download folder" });
    if (typeof dir === "string") save({ downloadRoot: dir });
  };
  const commit = (next = cats) => save({ categories: next });
  const update = (i: number, patch: Partial<(typeof cats)[number]>) => setCats(cats.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  return (
    <section>
      <h2>Folders and categories</h2>
      <div className="field">
        <label>Download folder</label>
        <div className="input-row">
          <input className="input selectable" value={s.downloadRoot} readOnly />
          <button className="btn" onClick={pick}>
            Change
          </button>
          <button className="btn ghost" onClick={() => api.openFolder(s.downloadRoot)}>
            Open
          </button>
        </div>
      </div>
      <Check
        checked={s.organizeByCategory}
        onChange={(v) => save({ organizeByCategory: v })}
        title="Sort files into category folders"
        hint="For example, videos go to Videos inside the download folder."
      />
      {!s.organizeByCategory && <div className="info-box destination-notice">
        <span>Category folders are off. New downloads go directly to <b>{s.downloadRoot}</b>.</span>
        <button className="btn" onClick={() => save({ organizeByCategory: true })}>Use category folders</button>
      </div>}
      {s.organizeByCategory && <p className="hint">New files use their category folder inside this root, such as <b>{s.downloadRoot.replace(/[\\/]$/, "")}\Videos</b>. Existing files stay in their current location.</p>}
      <h3>Categories</h3>
      <p className="hint" style={{ margin: 0 }}>
        Files are matched by extension. Anything that matches nothing goes to Other. A folder can be a name inside the download folder or a full path.
      </p>
      <div className="cat-table">
        <div className="cat-row head">
          <span>Name</span>
          <span>Folder</span>
          <span>Extensions</span>
          <span />
        </div>
        {cats.map((c, i) => (
          <div className="cat-row" key={c.id}>
            <input className="input" value={c.name} onChange={(e) => update(i, { name: e.target.value })} onBlur={() => commit()} aria-label="Category name" />
            <input className="input" value={c.folder} onChange={(e) => update(i, { folder: e.target.value })} onBlur={() => commit()} aria-label="Folder" />
            <input
              className="input"
              value={c.extensions.join(" ")}
              disabled={c.id === "other"}
              placeholder={c.id === "other" ? "Everything else" : "zip rar 7z"}
              onChange={(e) => update(i, { extensions: e.target.value.split(/[\s,]+/).filter(Boolean) })}
              onBlur={() => commit()}
              aria-label="Extensions"
            />
            <button
              className="icon-btn"
              disabled={c.id === "other"}
              title="Remove category"
              onClick={() => {
                const next = cats.filter((_, j) => j !== i);
                setCats(next);
                commit(next);
              }}
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
      <div>
        <button
          className="btn"
          onClick={() => {
            const next = [...cats.filter((c) => c.id !== "other"), { id: `custom-${Date.now()}`, name: "New category", folder: "New category", extensions: [] }, ...cats.filter((c) => c.id === "other")];
            setCats(next);
            commit(next);
          }}
        >
          <Plus size={15} /> Add category
        </button>
      </div>
    </section>
  );
}

function RateInput({ value, onSave, id }: { value: number; onSave: (v: number) => void; id: string }) {
  const [text, setText] = useState(fmt.rateText(value));
  const [bad, setBad] = useState(false);
  useEffect(() => setText(fmt.rateText(value)), [value]);
  return (
    <>
      <input
        id={id}
        className="input"
        value={text}
        placeholder="No limit"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const v = fmt.parseRate(text);
          setBad(v == null);
          if (v != null) onSave(v);
        }}
      />
      {bad && <span className="hint" style={{ color: "var(--danger)" }}>Use a value like 800 KB or 5 MB.</span>}
    </>
  );
}

function Connections({ s, save }: P) {
  const num = (v: string, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(+v || lo)));
  return (
    <section>
      <h2>Connections</h2>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="cpd">Connections per download</label>
          <Select id="cpd" className="select" value={s.maxConnectionsPerDownload} onValueChange={(value) => save({ maxConnectionsPerDownload: +value })}>
            {[1, 2, 4, 6, 8, 12, 16, 24, 32].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
          <span className="hint">More connections help on slow or distant servers. CrowDM backs off when a server refuses extra connections.</span>
        </div>
        <div className="field">
          <label htmlFor="tot">Connections in total</label>
          <input id="tot" className="input" type="number" min={1} max={256} defaultValue={s.maxTotalConnections} onBlur={(e) => save({ maxTotalConnections: num(e.target.value, 1, 256) })} />
        </div>
        <div className="field">
          <label htmlFor="limit">Overall speed limit</label>
          <RateInput id="limit" value={s.speedLimit} onSave={(v) => save({ speedLimit: v })} />
        </div>
        <div className="field">
          <label htmlFor="retry">Automatic retries</label>
          <input id="retry" className="input" type="number" min={0} max={100} defaultValue={s.retryAttempts} onBlur={(e) => save({ retryAttempts: num(e.target.value, 0, 100) })} />
          <span className="hint">For network errors and busy servers, {s.retryDelaySecs} seconds apart.</span>
        </div>
      </div>
      <div className="field">
        <label htmlFor="ua">Custom browser identity (User-Agent)</label>
        <input
          id="ua"
          className="input"
          defaultValue={s.userAgent ?? ""}
          placeholder="Default"
          onBlur={(e) => save({ userAgent: e.target.value.trim() || null })}
          spellCheck={false}
        />
        <span className="hint">Used for links you add in CrowDM. Downloads caught from a browser use that browser's identity.</span>
      </div>
    </section>
  );
}

function Torrents({s, save}: P) {
  const showToast = useStore((st) => st.showToast);
  const t=s.torrents;
  const setT=(patch:Partial<Settings["torrents"]>)=>save({torrents:{...t,...patch}});
  return <section>
    <h2>Torrents</h2>
    <p className="hint">Open a .torrent file with the magnet button in the toolbar, or paste a magnet link into Add URL. Choose the files and destination before starting.</p>
    <h3>Windows integration</h3>
    <div className="actions">
      <button className="btn" onClick={()=>api.registerTorrentHandlers().then(()=>showToast("CrowDM is registered for .torrent files and magnet links.")).catch((e)=>showToast(errorText(e),"error"))}>Register with Windows</button>
      <button className="btn" onClick={()=>api.chooseTorrentDefaults().catch((e)=>showToast(errorText(e),"error"))}>Choose defaults in Windows</button>
    </div>
    <p className="hint">Choose CrowDM for .torrent and MAGNET in Windows Default apps to use it automatically. Your existing default remains until you choose.</p>
    <h3>Connections and speed</h3>
    <div className="grid-2">
      <div className="field"><label htmlFor="torrent-peers">Maximum peers per torrent</label>
        <input key={t.peerLimit} id="torrent-peers" className="input" type="number" min="20" max="1000" defaultValue={t.peerLimit} onBlur={(e)=>setT({peerLimit:Math.max(20,Math.min(1000,Number(e.target.value)||200))})}/>
      </div>
      <div className="field"><label htmlFor="torrent-port">Incoming port</label>
        <input key={t.listenPort} id="torrent-port" className="input" type="number" min="0" max="65535" defaultValue={t.listenPort} onBlur={(e)=>setT({listenPort:Math.max(0,Math.min(65535,Number(e.target.value)||0))})}/>
        <span className="hint">0 chooses an available port automatically.</span>
      </div>
      <div className="field"><label htmlFor="torrent-upload">Upload limit</label>
        <input key={t.uploadLimit} id="torrent-upload" className="input" defaultValue={fmt.rateText(t.uploadLimit)} placeholder="No limit" onBlur={(e)=>{
          const limit=fmt.parseRate(e.target.value);
          if(limit==null||limit>0&&limit<16384){showToast("Use at least 16 KB/s, or leave it empty for no limit.","error");return;}
          setT({uploadLimit:limit});
        }}/>
        <span className="hint">If uploading saturates your connection, leave some upstream bandwidth free to improve download speed.</span>
      </div>
    </div>
    <Check checked={t.enableUpnp} onChange={(v)=>setT({enableUpnp:v})} title="Automatic port mapping (UPnP)" hint="Accept incoming peers when your router supports it. No Windows Firewall rules are changed automatically."/>
    <Check checked={t.enableUtp} onChange={(v)=>setT({enableUtp:v})} title="Connect using TCP and uTP" hint="Allow both peer transports. Turn off to use TCP only."/>
    <p className="hint">Restart CrowDM after changing peers, port or transports. DHT, tracker discovery and peer exchange are enabled for public torrents. Private tracker rules are respected; public trackers are never added automatically.</p>
    <h3>Sharing</h3>
    <p className="hint">Peers can see your IP address. CrowDM uploads pieces while downloading and stops sharing when the download completes. Finished torrents are not seeded in this preview.</p>
    <p className="hint">Downloads are unlimited by default and use verified pieces and sparse files. Actual speed depends on seeds, peers, disk, router and connection. BitTorrent v1 and hybrid torrents are supported. Nonzero torrent limits and each shared global bandwidth allowance require at least 16 KB/s.</p>
  </section>;
}

function Browsers({ s, save }: P) {
  const [status, setStatus] = useState<BrowserStatus | null>(null);
  const showToast = useStore((st) => st.showToast);
  const [sitesText, setSitesText] = useState(s.interception.excludedSites.join("\n"));
  const [extText, setExtText] = useState(s.interception.excludedExtensions.join(" "));
  useEffect(() => {
    api.browserStatus().then(setStatus);
  }, []);
  const i = s.interception;
  const setI = (patch: Partial<Settings["interception"]>) => save({ interception: { ...i, ...patch } });
  const connected = new Set(status?.connected.map((c) => c.browser));
  const reg = (id: string) => status?.integration.browsers.find((b) => b.browser === id)?.registered;

  return (
    <section>
      <h2>Browsers</h2>
      <Check checked={i.enabled} onChange={(v) => setI({ enabled: v })} title="Catch downloads from my browsers" hint="When a download starts in the browser, CrowDM takes it over and asks where to save it." />
      <Check checked={i.videoButton} onChange={(v) => setI({ videoButton: v })} title='Show a "Download video" button on web videos' hint="Choose MP4, MKV or MP3 for supported videos, YouTube pages and finite HLS/DASH streams. Protected and live streams are excluded." />
      <Check checked={i.includePrivate} onChange={(v) => setI({ includePrivate: v })} title="Also catch downloads from private windows" />
      <div className="grid-2">
        <div className="field">
          <label htmlFor="sites">Never catch downloads from these sites</label>
          <textarea
            id="sites"
            className="textarea"
            rows={4}
            value={sitesText}
            placeholder={"example.com\nintranet.local"}
            onChange={(e) => setSitesText(e.target.value)}
            onBlur={() => setI({ excludedSites: sitesText.split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean) })}
            spellCheck={false}
          />
        </div>
        <div className="field">
          <label htmlFor="exts">Leave these file types to the browser</label>
          <input
            id="exts"
            className="input"
            value={extText}
            placeholder="pdf jpg"
            onChange={(e) => setExtText(e.target.value)}
            onBlur={() => setI({ excludedExtensions: extText.split(/[\s,]+/).map((x) => x.replace(/^\./, "").toLowerCase()).filter(Boolean) })}
            spellCheck={false}
          />
          <label htmlFor="min" style={{ marginTop: 8 }}>
            Leave files smaller than this to the browser
          </label>
          <RateInput id="min" value={i.minSize} onSave={(v) => setI({ minSize: v })} />
        </div>
      </div>

      <h3>Extensions</h3>
      <div className="info-box">For CrowDM to handle downloads first, turn off browser integration in other download managers, or disable their browser extensions. Chrome does not provide an exclusive download-handler priority setting.</div>
      <div className="browser-list">
        {[
          ["chrome", "Google Chrome"],
          ["edge", "Microsoft Edge"],
          ["firefox", "Mozilla Firefox"],
        ].map(([id, label]) => (
          <div key={id}>
            <span style={{ fontWeight: 500 }}>{label}</span>
            <span className="state">
              {connected.has(id) ? (
                <span className="ok-text">Extension connected</span>
              ) : reg(id) ? (
                <span className="muted">Ready, extension not connected</span>
              ) : (
                <span className="muted">Not set up</span>
              )}
            </span>
          </div>
        ))}
      </div>
      <ol className="steps">
        <li>
          Chrome or Edge: open <code>chrome://extensions</code> or <code>edge://extensions</code>, turn on Developer mode, choose <b>Load unpacked</b> and pick the <code>chromium</code> folder.
        </li>
        <li>
          Firefox: open <code>about:debugging#/runtime/this-firefox</code> and choose <b>Load Temporary Add-on</b>, then pick <code>manifest.json</code> in the <code>firefox</code> folder. A signed Firefox add-on is needed for a permanent install.
        </li>
      </ol>
      <div className="input-row">
        <button className="btn" onClick={() => api.openExtensionsFolder().catch((e) => showToast(errorText(e), "error"))}>
          Open extension folder
        </button>
        <button
          className="btn ghost"
          onClick={() =>
            api
              .registerBrowsers()
              .then((st) => (setStatus(st), showToast("Browser connection repaired.")))
              .catch((e) => showToast(errorText(e), "error"))
          }
        >
          Repair browser connection
        </button>
      </div>
    </section>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function QueueSettings({ s, save }: P) {
  const sch = s.schedule;
  const setSch = (patch: Partial<Settings["schedule"]>) => save({ schedule: { ...sch, ...patch } });
  return (
    <section>
      <h2>Queue and schedule</h2>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="act">Queued downloads at the same time</label>
          <Select id="act" className="select" value={s.maxActiveDownloads} onValueChange={(value) => save({ maxActiveDownloads: +value })}>
            {[1, 2, 3, 4, 5, 6, 8, 10, 16].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
          <span className="hint">Downloads you start directly always run right away.</span>
        </div>
        <div className="field">
          <label htmlFor="after">When the queue finishes</label>
          <Select id="after" className="select" value={s.afterQueue} onValueChange={(value) => save({ afterQueue: value as Settings["afterQueue"] })}>
            <option value="nothing">Do nothing</option>
            <option value="notify">Show a notification</option>
            <option value="exitApp">Close CrowDM</option>
            <option value="sleep">Put the computer to sleep</option>
            <option value="shutdown">Shut down (with 60 seconds to cancel)</option>
          </Select>
        </div>
      </div>
      <h3>Schedule</h3>
      <Check checked={sch.enabled} onChange={(v) => setSch({ enabled: v })} title="Run the queue on a schedule" hint="Queued downloads only start inside this time window." />
      <div className="grid-2" style={{ opacity: sch.enabled ? 1 : 0.5 }}>
        <div className="field">
          <label htmlFor="st">Start at</label>
          <input id="st" className="input" type="time" value={sch.startTime} disabled={!sch.enabled} onChange={(e) => setSch({ startTime: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="sp">Stop at</label>
          <input id="sp" className="input" type="time" value={sch.stopTime ?? ""} disabled={!sch.enabled} onChange={(e) => setSch({ stopTime: e.target.value || null })} />
          <span className="hint">Leave empty to run until the queue is done.</span>
        </div>
      </div>
      <div className="pill-days" style={{ opacity: sch.enabled ? 1 : 0.5 }}>
        {DAYS.map((d, i) => (
          <button
            key={d}
            className={sch.days[i] ? "on" : ""}
            disabled={!sch.enabled}
            onClick={() => setSch({ days: sch.days.map((v, j) => (j === i ? !v : v)) })}
            aria-pressed={sch.days[i]}
          >
            {d}
          </button>
        ))}
      </div>
    </section>
  );
}

function About() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [mem, setMem] = useState<{ pid: number; name: string; privateBytes: number }[] | null>(null);
  useEffect(() => {
    api.appInfo().then(setInfo);
  }, []);
  const total = mem?.reduce((a, m) => a + m.privateBytes, 0) ?? 0;
  return (
    <section>
      <h2>About CrowDM</h2>
      <Logo size={72} />
      <p style={{ margin: 0, color: "var(--text-2)" }}>
        Version {info?.version} {info?.portable ? "(portable)" : ""}
      </p>
      <div className="field">
        <label>Data folder</label>
        <div className="input-row">
          <input className="input selectable" readOnly value={info?.dataDir ?? ""} />
          <button className="btn ghost" onClick={() => api.openDataFolder()}>
            Open logs
          </button>
        </div>
      </div>
      <div className="field">
        <label>Memory use</label>
        {mem ? (
          <div className="hint" style={{ color: "var(--text-2)" }}>
            {fmt.bytes(total)} private memory across {mem.length} processes ({mem.map((m) => `${m.name} ${fmt.bytes(m.privateBytes)}`).join(", ")})
          </div>
        ) : (
          <div>
            <button className="btn" onClick={() => api.memoryUsage().then(setMem)}>
              Measure
            </button>
          </div>
        )}
      </div>
      <p className="hint" style={{ margin: 0 }}>
        Source code and issue tracker: github.com/Syst4n/CrowDM
      </p>
    </section>
  );
}
