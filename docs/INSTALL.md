# Download and install CrowDM

CrowDM 0.3.2 is an early Windows preview for Windows 10/11, 64-bit.

## Get the app

1. Open [CrowDM Releases](https://github.com/Syst4n/CrowDM/releases).
   For this preview, use the [0.3.2 release](https://github.com/Syst4n/CrowDM/releases/tag/v0.3.2).
2. Download `CrowDM_0.3.2_x64-setup.exe`. Run it to install for your Windows
   user. Administrator rights are not required. WebView2 is installed if needed.
3. Open CrowDM from the Start menu.

Preview builds are currently unsigned. Download from this repository and
compare the SHA-256 hash with the release's `SHA256SUMS.txt`:

```powershell
Get-FileHash .\CrowDM_0.3.2_x64-setup.exe -Algorithm SHA256
```

The installer includes video tools and the browser extensions. They are
installed under `%LOCALAPPDATA%\CrowDM`. No Python installation is needed.

## Chrome and Edge

1. In CrowDM, open **Settings → Browsers → Open extension folder**.
2. Open `chrome://extensions` in Chrome, or `edge://extensions` in Edge.
3. Enable **Developer mode**, choose **Load unpacked**, and select the
   `chromium` folder from the extension directory.
4. Pin CrowDM to the browser toolbar if desired. Its popup reports the
   connection state and can pause capture for that browser.

Alternatively, download the Chromium extension ZIP from the release,
extract it into a permanent folder, and choose that folder in step 3.
The desktop app must also be installed and started once to register the
native messaging connection. Keep the extracted folder in place.

**Use CrowDM as your download handler:** disable the browser extensions of
Free Download Manager, Internet Download Manager or other download managers,
or turn off their browser integration. Keep CrowDM's capture enabled.
Browsers do not provide an exclusive priority order for competing download
manager extensions. CrowDM's app setting cannot override another extension.

## Firefox

Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**,
then select `manifest.json` in CrowDM's `firefox` folder. The Firefox ZIP in
the release contains the same files. This preview is not store-signed, so
Firefox removes the temporary add-on after a browser restart. A permanent
Firefox store release is planned.

## Download files, videos and audio

- Click a normal file download link. Choose a filename and folder in CrowDM,
  then **Start download** or **Add to queue**. **Download in browser** hands
  the download back to the browser.
- Add a URL directly with **Ctrl+N**. Paste a supported video page to resolve
  available formats, rather than downloading the page as HTML.
- Hover over a video. The faint Nightwing icon at the top right expands to
  **Download video**. Click it and choose an available format/quality.
- Choose **MP4** for an MP4 video with audio, or **MKV** for the available
  source codecs in a flexible container. Choices depend on the source.
- Choose **MP3** to download and convert the audio. CrowDM automatically
  selects Audio and its folder; you can still choose a custom destination.
  Available artwork is embedded. Conversion does not improve source quality.
- Sizes marked **About** or **≈** are estimates. Streaming bitrate and audio
  processing can change the final size. Finite HLS streams are checked for
  an ending; live, unfinished and protected streams are excluded.
- Pause and resume from the list. Use the folder button beside a row to
  reveal its file. Drag the divider above the details panel to resize it.
- Sort with the toolbar menu. Adjust themes and motion under
  **Settings → Appearance**; startup and sleep options are under **General**.
- In Appearance, choose **Light**, **Dark** or **Match Windows**, then pick
  a palette. Use **Preview motion** to check animation. Windows reduced-motion
  preferences are followed unless you turn that preference off explicitly.
- In **Settings → Folders and categories**, enable **Sort files into category
  folders** to save files under `Videos`, `Audio`, `Archives`, and the other
  category folders inside your chosen download folder. With it off, files go
  directly into the download folder. Changing the root does not move old files.

## Update an existing installation

Open **App updates** at the bottom of the sidebar (beside Settings). It checks
for an announced update when opened and shows its version and “What's New.”
The button shows **New** when an update is waiting. Download verified installer
saves a normal checksum-checked job; its progress stays visible if you leave
the page. You choose when to pause transfers and open the installer.
Development commits and unannounced previews do not generate update notices.
The same page explains extension updates and compares connected versions.

Pause active downloads, close CrowDM, and run the newer installer. Download
history, settings and partial files are retained. Then open the browser's
extension page and click **Reload** on CrowDM. Refresh video tabs that were
already open so they receive the updated content script. After that, moving
between YouTube videos and playlist items does not require a page refresh.

## Torrents and magnet links

Use the magnet button beside Add URL to choose .torrent files, or paste a
magnet link into Add URL. CrowDM resolves metadata, shows files and sizes,
and lets you choose what to download before starting. Torrents use the
Torrents category folder; you can change the destination in the dialog.

The installer registers CrowDM for Windows Open with and MAGNET links.
If another app is currently the default, choose CrowDM in the Windows chooser
or use **Settings → Torrents → Choose defaults in Windows**. Registration
never overrides another app's default without your choice. “Register with
Windows” repairs the entries after a portable app is moved.

Torrent settings include peer limit, incoming port (0 chooses automatically),
UPnP port mapping, TCP/uTP and upload bandwidth. Restart after changing peers,
port or transports. Public DHT, trackers and peer exchange aid discovery;
private torrent rules are respected. No random public trackers are added.
Downloads are uncapped by default. A healthy swarm, reachable incoming port,
spare upstream capacity and fast storage determine actual speed. Each nonzero
torrent bandwidth share must be at least 16 KiB/s. Peers can see your IP.
Pieces are uploaded during downloading; sharing stops at completion.
v1/hybrid torrents are supported; v2-only metadata and completed seeding are
not included in this preview.

## Link Grabber and multipart packages

1. Open **Link Grabber**, paste a list of URLs or copied link text, then choose
   **Analyze links**. Ctrl+V outside a text field routes multiple links here.
   Or highlight links on a browser page, hover over the faint CrowDM icon
   beside the selection and click **Collect links with CrowDM**. It opens the
   app's Link Grabber with that batch. Hyperlinked labels work too. A selection
   context-menu command provides another way to collect visible URL text.
2. Or enter a page address and choose **Collect links from page**. Explicit
   file links and simple host download targets are supported. Login/captcha
   pages and unsupported host systems may still require your browser.
3. Review availability and duplicates. Only ready files are selected. Related
   names such as `Sample.part01.rar` / `Sample.part02.rar` share a package.
4. Rename package folders, or give several groups the same name to combine
   them. Choose a destination and **One folder per package**.
5. **Add selected to queue** adds all selected parts with the usual queue
   concurrency, retries, limits and schedule. If the queue is held, they wait.
6. Open **Packages** for aggregate progress and package pause/resume/folder
   controls. Each part is still visible in All downloads.
7. To stop a batch, use **Cancel package** (finished files stay on disk) or
   **Cancel and delete files** (click twice to confirm; partial files are
   deleted, finished files go to the Recycle Bin and the emptied package folder
   is removed). **Cancel all packages** and **Clear finished packages** act on
   every package at once.

In the collected-links list, **Clear all** (click twice to confirm) empties the
inbox and stops checking, **Clear unavailable** removes links that failed or
were not checked, and **Check again** re-checks them. Some file hosts block
automated checks (HTTP 403) or need a browser verification step; open those
links in your browser instead.

The inbox is saved locally between runs. **Settings → Batch downloads** offers
optional clipboard collection, duplicate skipping, package notification
grouping, link-check concurrency and inbox limits. Clipboard monitoring is
off initially and collects quietly; copying links never starts downloads.
Only extracted links are saved. Checking them contacts their sites.
Archive parts remain separate files in the package folder; automatic archive
extraction, passwords and multipart assembly are not yet provided.

The download counter under Updates and downloads shows public GitHub app asset
downloads by version. It does not count unique people or active installations.
No usage-reporting service is enabled.

Windows notifications use CrowDM's name and Nightwing icon for installed,
portable and local builds. Use **Settings → General → Test CrowDM notification**
to check them. Windows notification permissions and Do Not Disturb still apply.

## AI agents (MCP)

CrowDM includes a Model Context Protocol server so local AI agents can queue
file and video downloads, follow their progress and get the finished file
path. It is `crowdm-host.exe --mcp` in the installation folder. **Settings →
Agents (MCP)** shows the exact configuration to copy and can turn agent access
off. For Claude Code:

```powershell
claude mcp add crowdm --scope user -- "$env:LOCALAPPDATA\CrowDM\crowdm-host.exe" --mcp
```

Other MCP clients use `{"command": "<install folder>\crowdm-host.exe", "args": ["--mcp"]}`.
Tools: `download_file`, `download_video` (quality `best`, `1080p`, `720p`,
`mp4`, `audio`…), `list_video_formats`, `get_download`, `wait_for_download`,
`list_downloads`, `pause_download`, `resume_download`, `cancel_download` and
`crowdm_status`. The server starts CrowDM in the background if needed. Only
programs running under your Windows account can connect. Agent downloads are
labelled “Added by an AI agent”.

## Portable version

Extract the portable ZIP into a writable folder and run `CrowDM.exe`. Keep
the native host, `tools`, `extensions`, and the empty `portable` marker
together. History and settings live in its `data` folder. Run the app once
after moving it to register its new browser connection path.

## Troubleshooting

- **Another manager opens first:** disable its browser extension/integration.
- **No dialog:** open CrowDM, check its toolbar popup, and use
  **Settings → Browsers → Repair browser connection**. Check that capture is
  enabled and the site/file type is not excluded.
- **Wrong or stale video:** reload the updated extension and refresh that
  tab once after upgrading. Reopen the download menu on the current video.
- **Video unavailable:** it may be private, protected, live, expired,
  region-limited or unsupported. Universal downloading is not possible.
- **Large stream:** an unknown size does not mean a small file. High-bitrate
  films can be several gigabytes. CrowDM estimates finite playlists, stops
  unavailable fragments and unusually oversized transfers, and verifies
  the completed media duration when the source provides it.
- **Missing thumbnail:** previews use local completed files. Images display
  their contents, videos display a frame, and audio displays embedded cover
  art. Files without a decodable preview keep the category icon.

Remove CrowDM through Windows **Settings → Apps**. Downloaded files are not
deleted. Keep a copy of its database and download folders when backing up.

### File-host verification

If Link Grabber reports HTTP 403, use **Open in browser** to check the host’s verification or access requirements. A verification challenge cannot be completed by the background checker. Use the host’s actual download button; the browser extension can hand the resulting file request to CrowDM. Use **Retry unavailable** to recheck saved links. Some hosts require browser-only downloads.

Open **App updates** at the bottom of the main sidebar, then **Check for updates**. This checks owner-announced updates; public preview builds can be newer.
