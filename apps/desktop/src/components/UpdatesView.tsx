import { useEffect, useState } from "react";
import { api, errorText, type AnnouncedUpdate, type DownloadCounts, type BrowserStatus } from "../lib/api";
import { useStore } from "../lib/store";
import * as fmt from "../lib/format";

let checkedThisSession = false;
const remember = (r: AnnouncedUpdate | null) => { checkedThisSession = true; useStore.getState().setAvailableUpdate(r); };
export function UpdateNotice() {
  const settings = useStore(s=>s.settings);
  const release = useStore(s=>s.availableUpdate);
  const [expanded,setExpanded] = useState(false);
  useEffect(()=>{
    if(!settings?.updates.checkAutomatically)return;
    const check=()=>{const last=Number(localStorage.getItem("crowdm.lastUpdateCheck")??0);if(checkedThisSession&&Date.now()-last<24*60*60*1000)return;
      void api.checkUpdate().then(r=>{localStorage.setItem("crowdm.lastUpdateCheck",String(Date.now()));remember(r);}).catch(()=>{});};
    const timer=window.setTimeout(check,5000);const interval=window.setInterval(check,60*60*1000);
    return()=>{clearTimeout(timer);clearInterval(interval);};
  },[settings?.updates.checkAutomatically]);
  if(!release||settings?.updates.dismissedVersion===release.version)return null;
  return <div className="update-banner"><span>CrowDM {release.version} is available</span><button className="btn ghost" onClick={()=>useStore.getState().openUpdates()}>Open App updates</button><button className="btn ghost" onClick={()=>setExpanded(v=>!v)}>What’s New</button><button className="btn ghost" onClick={()=>{
    if(!settings)return;void api.saveSettings({...settings,updates:{...settings.updates,dismissedVersion:release.version}}).then(s=>useStore.getState().setSettings(s)).catch(e=>useStore.getState().showToast(errorText(e),"error"));
  }}>Later</button>{expanded&&<div className="update-banner-detail"><ReleaseDetails release={release}/></div>}</div>;
}
function ReleaseDetails({release}:{release:AnnouncedUpdate}){
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  // The installer job lives in the download list, so its state survives
  // leaving and reopening this page.
  const job=useStore(s=>Object.values(s.jobs).filter(j=>j.url===release.installerUrl).sort((a,b)=>b.createdAt-a.createdAt)[0]);
  const action=async()=>{setBusy(true);setError("");try{if(job?.state==="completed"){await api.installUpdate(job.id);}else{await api.downloadUpdate();}}catch(e){setError(errorText(e));}finally{setBusy(false);}};
  const percent=job?.size?Math.floor(job.downloaded/job.size*100):null;
  const label=busy?"Working…":job?.state==="completed"?"Pause downloads and open installer":job?.state==="downloading"?`Downloading and verifying…${percent!=null&&job?.size?` ${fmt.progressText(job.downloaded,job.size)}`:""}`:job?.state==="queued"?"Waiting in the queue…":job?.state==="failed"||job?.state==="paused"?"Resume installer download":"Download verified installer";
  return <div className="release-details"><h3>What’s New in {release.version}</h3><ul>{release.whatsNew.map((s,i)=><li key={i}>{s}</li>)}</ul><button className="btn primary" disabled={busy||job?.state==="downloading"||job?.state==="queued"} onClick={()=>void action()}>{label}</button>{job?.state==="failed"&&job.error&&<p role="alert">{job.error.message}</p>}<p className="hint">You choose when to install. The installer preserves your history and settings. Extension version for this update: {release.extensionVersion}.</p>{error&&<p role="alert">{error}</p>}</div>;
}
export function UpdatesView(){
  const settings=useStore(s=>s.settings);
  const release=useStore(s=>s.availableUpdate);
  const [version,setVersion]=useState("");
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const [counts,setCounts]=useState<DownloadCounts|null>(null);
  const [browsers,setBrowsers]=useState<BrowserStatus|null>(null);
  const check=async()=>{setBusy(true);setStatus("Checking for updates…");try{const r=await api.checkUpdate();localStorage.setItem("crowdm.lastUpdateCheck",String(Date.now()));remember(r);setStatus(r?`Version ${r.version} is available.`:"CrowDM is up to date.");}catch(e){setStatus(errorText(e));}finally{setBusy(false);}};
  useEffect(()=>{void api.appInfo().then(i=>setVersion(i.version));void api.browserStatus().then(setBrowsers).catch(()=>{});if(!checkedThisSession)void check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  return <section><h2>App updates</h2><p>Installed version: <strong>{version}</strong></p><div className="buttons"><button className="btn" disabled={busy} onClick={()=>void check()}>{busy?"Checking…":"Check for updates"}</button></div>{status&&<p role="status">{status}</p>}{release&&<ReleaseDetails release={release}/>}<label className="check"><input type="checkbox" checked={settings?.updates.checkAutomatically??true} onChange={e=>{if(settings)void api.saveSettings({...settings,updates:{...settings.updates,checkAutomatically:e.target.checked}}).then(s=>useStore.getState().setSettings(s)).catch(e=>setStatus(errorText(e)));}}/><span>Check for announced updates daily<div className="hint">One quiet in-app notice. No automatic installation.</div></span></label>
  <h3>Browser extension updates</h3><p className="hint">App updates include matching extension files. Unpacked Chrome/Edge extensions need a manual reload; Firefox temporary extensions need to be loaded again. A future store release can update extensions automatically.</p>
  <p>Bundled extension: {version}</p>{browsers?.connected.map((b,i)=><p key={i}>{b.browser}: {b.extensionVersion}{b.extensionVersion!==version?" — update or reload recommended":" — up to date"}</p>)}{!browsers?.connected.length&&<p className="hint">No browser connected. Connect CrowDM’s extension to check its version.</p>}
  <ol className="extension-steps"><li>Install the app update first.</li><li>Open the extension files below. For Chrome or Edge, open Manage extensions, enable Developer mode, then reload CrowDM. If its folder moved, use Load unpacked and choose the chromium folder.</li><li>For Firefox, open about:debugging → This Firefox → Load Temporary Add-on, then choose firefox/manifest.json.</li><li>Refresh video tabs that were already open, then return here to check the connected version.</li></ol><button className="btn" onClick={()=>void api.openExtensionsFolder().catch(e=>setStatus(errorText(e)))}>Open extension files</button>
  <h3>Community download counter</h3><p className="hint">Public GitHub installer and portable download counts, by version. Downloads can include repeat downloads and automated requests. Active users and installed-version counts are unavailable; CrowDM sends no usage reports.</p><button className="btn" disabled={busy} onClick={()=>{setBusy(true);void api.downloadCounts().then(setCounts).catch(e=>setStatus(errorText(e))).finally(()=>setBusy(false));}}>Refresh download counts</button>{counts&&<><p><strong>{counts.total.toLocaleString()}</strong> app downloads on GitHub</p><table className="counts-table"><thead><tr><th>Version</th><th>Downloads</th></tr></thead><tbody>{counts.versions.map(v=><tr key={v.version}><td>{v.version}</td><td>{v.downloads.toLocaleString()}</td></tr>)}</tbody></table></>}
  </section>;
}
