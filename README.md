# Scarlet Script

A local Descript-style text-based video editor and thumbnail viewer for [Scarlet](https://github.com/Forward-Future/scarlet).

It connects directly to a running **Scarlet Desktop** instance over Scarlet's built-in MCP server (`scarlet-engine mcp`) and local session API — no fork of Scarlet required. Every edit commits directly into Scarlet's versioned multi-track timeline and updates Scarlet Desktop live.

## Features

- **Text-based cutting (`⌫` / `Delete`):** Select words or sentences in the transcript and press Backspace/Delete to cut across all synced tracks (camera video, external mic audio, overlays) via Scarlet's `dialogue_apply_cuts` (quiet-edge snapping + audio crossfade) with automatic fallback to `timeline_propose` (`rippleDelete`).
- **Inline struck-through cuts + Restore:** See removed words inline at each join and restore any cut in one click (`restoreCut`).
- **Drag-and-drop paragraph reordering:** Drag any paragraph's `⋮⋮` handle to slice and reorder sections across all synced tracks.
- **Filler word & pause cleanup:** Highlights filler words (`um`, `uh`, `you know`, etc.) and configurable long pauses (`0.5s`–`2.0s`), with single-click pause trimming and one-click batch removal/trimming.
- **Synced multi-track playback:** Streams Scarlet's video proxy in sync with separate mic WAV audio and overlay graphics (zero re-encoding, zero re-transcription), skipping cuts automatically while following the active word (`Space`, `J`/`K`/`L`, `1x`–`2x` speed).
- **Undo / Redo & Version History:** Full `⌘Z` / `⇧⌘Z` and version picker backed by Scarlet's `version_restore` MCP tool.
- **Thumbnails & Images tab:** Inspect all project images/thumbnails at full resolution, in a 168px YouTube phone-feed preview, with a B&W contrast check and simulated YouTube duration badge.
- **Lightweight UI:** Built with [Basecoat](https://github.com/hunvreus/basecoat) (`basecoat-css/nova`) + Tailwind CSS v4 (dark & light mode, zero heavy component runtime).

## Requirements

- [Scarlet Desktop](https://github.com/Forward-Future/scarlet) installed and running locally
- Node.js 22+ and `pnpm`

## Quick start

```bash
git clone https://github.com/danduma/scarlet-descript.git
cd scarlet-descript
pnpm install
pnpm build
pnpm start
```

Open **http://127.0.0.1:4310** while Scarlet Desktop is open.

For hot-reload development:

```bash
pnpm dev
# opens Vite on http://localhost:5178 proxying API/MCP to http://127.0.0.1:4310
```

## How it connects to Scarlet

1. Reads Scarlet Desktop's local `desktop-session.json` (auto-detected from `~/Library/Application Support/com.forwardfuture.scarlet/`, or set `SCARLET_DATA`).
2. Spawns `scarlet-engine mcp` over stdio for all timeline mutations (`dialogue_apply_cuts`, `timeline_propose`, `version_restore`, `project_select`).
3. Proxies Range-enabled media streams (`/proxy` and `/file`) and reads transcripts/versions from Scarlet's local engine so your Scarlet session token never leaves the local Node backend.

### Optional environment variables

- `SCARLET_DATA` — custom Scarlet library data directory
- `SCARLET_ENGINE_BIN` — custom path to `scarlet-engine` (auto-detected from `/Applications/Scarlet.app`)
- `PORT` — server port (default `4310`)

## License

[MIT](LICENSE)
