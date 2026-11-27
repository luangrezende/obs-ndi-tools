# obs-ndi-tools

[![CI](https://github.com/luangrezende/obs-ndi-tools/actions/workflows/ci.yml/badge.svg)](https://github.com/luangrezende/obs-ndi-tools/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Three small tools I wrote while running a camera from one PC to another over NDI into OBS (for eye-contact video in
calls). No dependencies: Node.js 22+ and, for the clap test, ffmpeg.

| Tool | Problem it solves |
|---|---|
| **`obs-freeze-watchdog`** | An NDI (or other) source in OBS sometimes freezes on the last frame and stays frozen. The watchdog grabs a tiny thumbnail every few seconds and, when it stops changing, deactivates and reactivates the source. |
| **`av-sync`** | "Is my video behind my audio, and by how much?" Clap a few times on camera, record, and it measures the lag between each clap's sound and the hands' motion. The median is the audio delay to set in OBS. |
| **`obs-cli`** | Poke OBS from a terminal: inspect a source, record N seconds, read an input's peak level, screenshot a source, or send any obs-websocket request. |

## Setup

1. OBS 28+ with WebSocket on: *Tools → WebSocket Server Settings → Enable WebSocket server*.
2. Node.js 22 or newer.
3. `git clone https://github.com/luangrezende/obs-ndi-tools` (or `npm install -g github:luangrezende/obs-ndi-tools`
   to get the three commands on your PATH).

The tools find the WebSocket port and password in OBS's own config file, so on the OBS machine there is nothing to
set. To reach OBS on another machine, or override: `OBS_WS_HOST`, `OBS_WS_PORT`, `OBS_WS_PASSWORD`.

## obs-freeze-watchdog

```powershell
node bin/obs-freeze-watchdog.mjs "NDI Camera" --interval 5 --checks 2 --log "$env:TEMP\obs-watchdog.log"
```

Every `--interval` seconds it takes a 160×90 thumbnail of the source. After `--checks` identical thumbnails in a
row it sets the source's `active` setting off and on again, which is what unticking and ticking *active* does on a
DistroAV (NDI) source. It reconnects by itself if OBS restarts. Run it at logon with a shortcut in `shell:startup`
pointing to `node.exe` with these arguments.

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
in OBS (*Advanced Audio Properties*). How it works: audio peak level per 10 ms (ffmpeg `astats`) finds each clap's
onset; the frame-to-frame difference (`tblend` + `signalstats`) finds the frame with the most motion right after it.

## obs-cli

```text
obs-cli inspect <scene> <source>   canvas, program scene, transform, settings and filters of a source
obs-cli record [seconds=20]        record N seconds, print the file path
obs-cli meter <input> [seconds=5]  peak level of an audio input in dBFS
obs-cli shot <source> [file]       1280x720 PNG of a source
obs-cli call <Request> [json]      any obs-websocket request, e.g. call GetVersion
```

## Development

```powershell
npm test     # node --test, no dependencies
```

## License

MIT
