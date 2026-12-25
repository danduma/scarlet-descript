# Scarlet Script

A local Descript-style text-based video editor and thumbnail viewer that connects directly to a running **Scarlet Desktop** instance over Scarlet's MCP server (`scarlet-engine mcp`) and local session API.

Every cut, restore, filler removal, pause trim, paragraph reorder, and undo/redo is committed straight into Scarlet's versioned multi-track timeline and updates Scarlet Desktop live.

## Features

- **Text-based editing:** Select words/sentences in the transcript and press `Backspace` / `Delete` to cut across all synced tracks (`v1` video, `a1` external mic, `v2` overlays) via Scarlet's `dialogue_apply_cuts` / `timeline_propose` (`rippleDelete`).
- **Inline struck-through cuts + Restore:** See removed words inline at each join and click **Restore** (`restoreCut`) to bring them back.
- **Drag-and-drop paragraph reordering:** Drag any paragraph's `⋮⋮` handle to reorder sections across all tracks in sync.
- **One-click filler & pause cleanup:** Highlights filler words (`um`, `uh`, `you know`, etc.) and configurable long pauses with one-click batch removal/trimming.
- **Synced multi-track playback:** Plays Scarlet's fast video proxy alongside your separate mic WAV audio and overlay graphics, skipping cuts automatically while highlighting the active word.
- **Undo / Redo & Version History:** Full `⌘Z` / `⇧⌘Z` and version picker backed by Scarlet's `version_restore` MCP tool.
- **Thumbnails & Images tab:** View all generated project thumbnails at full resolution, in 168px YouTube phone-feed preview, with a B&W contrast check and bottom-right duration badge overlay.

## Usage

1. Make sure **Scarlet.app** is open.
2. Run:

```bash
pnpm install
pnpm dev
```

3. Open **http://localhost:5178** (or run `pnpm build && pnpm start` for a single server on **http://127.0.0.1:4310**).

## Environment overrides (optional)

- `SCARLET_DATA` — custom Scarlet library data directory (auto-detected from `~/Library/Application Support/com.forwardfuture.scarlet/` by default)
- `SCARLET_ENGINE_BIN` — custom path to `scarlet-engine` (auto-detected from `/Applications/Scarlet.app` by default)
- `PORT` — backend server port (default `4310`)
