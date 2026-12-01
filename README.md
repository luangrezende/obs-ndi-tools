# obs-ndi-tools

[![CI](https://github.com/luangrezende/obs-ndi-tools/actions/workflows/ci.yml/badge.svg)](https://github.com/luangrezende/obs-ndi-tools/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Three small [OBS](https://obsproject.com) tools for a webcam or [NDI](https://ndi.video) camera: restart a source
that froze, measure how far video lags audio, and script OBS from a terminal. No npm dependencies: Node.js 22+ and,
for the clap test, ffmpeg.

```mermaid
flowchart LR
    cfg["OBS obs-websocket config.json<br/>or OBS_WS_* env vars"]
    obs["OBS Studio<br/>(WebSocket server)"]
    src["NDI or webcam source"]
    wd["obs-freeze-watchdog"]
    cli["obs-cli"]
    avs["av-sync"]
    ff["ffmpeg"]
    rec["recording file"]
    cfg -->|"port, password"| wd
    cfg -->|"port, password"| cli
    src -->|"video"| obs
    wd -->|"GetSourceScreenshot, SetInputSettings active"| obs
    cli -->|"StartRecord, StopRecord, GetInputSettings, any request"| obs
    obs -->|"records"| rec
    rec -->|"input"| avs
    avs -->|"astats and signalstats"| ff
```

| Tool | Problem it solves |
|---|---|
| **`obs-freeze-watchdog`** | An NDI (or other) source in OBS sometimes freezes on the last frame and stays frozen. The watchdog grabs a tiny thumbnail every few seconds and, when it stops changing, deactivates and reactivates the source. |
| **`av-sync`** | "Is my video behind my audio, and by how much?" Clap a few times on camera, record, and it measures the lag between each clap's sound and the hands' motion. The median is the audio delay to set in OBS. |
| **`obs-cli`** | Poke OBS from a terminal: inspect a source, record N seconds, read an input's peak level, screenshot a source, or send any obs-websocket request. |

**Status:** early beta (0.1.0, November 2026), maintained. I use it on my own setup, a camera sent from one PC to
another over NDI for eye-contact video in calls; tests pass on Windows and Ubuntu in CI. Bug reports and ideas go in
[issues](https://github.com/luangrezende/obs-ndi-tools/issues).

## Why not by hand?

- **Frozen source**: unticking and ticking *active* fixes it, once you notice. The watchdog notices for you, and it
  runs outside OBS, so it reconnects when OBS restarts.
- **Audio/video sync**: setting *Sync Offset* by ear is guesswork. The clap test measures the lag from a recording
  and gives you a number in milliseconds.
- **Terminal control**: [obs-cmd](https://github.com/grigio/obs-cmd) is a standalone obs-websocket CLI.
  `obs-cli` here is a few Node scripts that read the WebSocket port and password from OBS's own config, and include
  `inspect`, `meter` and `shot` for debugging a camera setup.

## Quick start

1. OBS 28+ with WebSocket on: *Tools → WebSocket Server Settings → Enable WebSocket server*.
2. Node.js 22 or newer. Used day to day on Windows and tested on Ubuntu in CI; macOS is untested but the tools
   look for OBS's config in `~/Library/Application Support` there.
3. `git clone https://github.com/luangrezende/obs-ndi-tools` and run the tools as `node bin/<tool>.mjs`, or
   `npm install -g github:luangrezende/obs-ndi-tools` to get `obs-freeze-watchdog`, `av-sync` and `obs-cli` on your
   PATH.

The tools find the WebSocket port and password in OBS's own config file, so on the OBS machine there is nothing to
set. To reach OBS on another machine, or override: `OBS_WS_HOST`, `OBS_WS_PORT`, `OBS_WS_PASSWORD`.

## obs-freeze-watchdog

```powershell
node bin/obs-freeze-watchdog.mjs "NDI Camera" --interval 5 --checks 2 --log "$env:TEMP\obs-watchdog.log"
```

Every `--interval` seconds it takes a 160×90 thumbnail of the source. When the thumbnail has not changed for
`--checks` checks in a row, it sets the source's `active` setting off and on again, which is what unticking and
ticking *active* does on a [DistroAV](https://github.com/DistroAV/DistroAV) (NDI) source. It reconnects by itself if
OBS restarts. Run it at logon with a shortcut in `shell:startup` pointing to `node.exe` with these arguments.

Caveats: a source that legitimately shows a still image (a static slide) looks frozen, so point it at a live camera.
Tested with DistroAV NDI sources; for other source types check that toggling `active` restarts them.

## av-sync

```powershell
node bin/obs-cli.mjs record 15          # or record in OBS yourself
node bin/av-sync.mjs "C:\Videos\2026-11-27 18-00-00.mkv"
```

Clap 4–6 times, about a second apart, with your hands clearly in frame. Output:

```json
{ "audioFloorDb": -62.1, "claps": [ { "audio": 2.41, "video": 2.46, "lagMs": 50 }, ... ], "medianVideoLagMs": 50 }
```

A positive `medianVideoLagMs` means video arrives later than audio: add that much *Sync Offset* to the microphone
in OBS (*Advanced Audio Properties*). How it works: the audio peak level per 480-sample block (10 ms at 48 kHz,
ffmpeg `astats`) finds each clap's onset; the frame-to-frame difference (`tblend` + `signalstats`) finds the frame
with the most motion right after it.

## obs-cli

```text
obs-cli inspect <scene> <source>   canvas, program scene, transform, settings and filters of a source
obs-cli record [seconds=20]        record N seconds, print the file path
obs-cli meter <input> [seconds=5]  peak level of an audio input in dBFS
obs-cli shot <source> [file]       1280x720 PNG of a source
obs-cli call <Request> [json]      any obs-websocket request, e.g. call GetVersion
```

From a clone, use `node bin/obs-cli.mjs` in place of `obs-cli`.

## Development

```powershell
npm test     # node --test, no dependencies
```

## License

[MIT](LICENSE). Not affiliated with OBS Project, NDI or DistroAV.
