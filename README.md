# Selected Folder Router

An Obsidian plugin that routes **new notes and new folders** to the folder
currently selected in the file explorer — no more dragging files from the
vault root afterwards.

## Features

- **Route new notes** — `Ctrl/Cmd+N` and the "New note" button create the
  note inside the folder you last clicked in the file explorer (clicking a
  file selects its parent folder).
- **Route new folders** — the "New folder" toolbar button creates the folder
  inside the selected folder instead of the vault root. The rename prompt
  opens automatically.
- **Rename on double click** — double-clicking an item in the file explorer
  opens the inline rename prompt.
- **Fixed target folder** — optionally pin a folder in the settings to
  override selection-based routing.

## Usage

1. Click a folder in the file explorer to select it as the target.
2. Create a note (`Ctrl/Cmd+N`) or a folder (toolbar button) — it lands in
   the selected folder.
3. Use the command palette to pick or clear a fixed target folder:
   - *Selected Folder Router: Pick target folder*
   - *Selected Folder Router: Clear target folder*
   - *Selected Folder Router: New note in target folder*

## Settings

| Setting | Description |
|---|---|
| Route new notes to selected folder | Routes `Ctrl/Cmd+N` notes to the selected folder |
| Route new folders to selected folder | Routes new root-level folders to the selected folder |
| Rename on double click | Double-click in the file explorer starts a rename |
| Fixed target folder | Overrides the selected folder when set |

## Installation

### From the community plugins (after approval)

1. Open **Settings → Community plugins**.
2. Turn off Restricted mode, then **Browse** and search for
   "Selected Folder Router".
3. Install and enable.

### Manual

1. Download `main.js` and `manifest.json` from the
   [latest release](../../releases).
2. Put them into `<vault>/.obsidian/plugins/selected-folder-router/`.
3. Enable the plugin in **Settings → Community plugins**.

## Compatibility

Built and tested on desktop Obsidian. Mobile behaviour of the internal APIs
used by this plugin has not been verified.

## License

[MIT](LICENSE)
