# Install and use

## Install

The [latest release](https://github.com/timtey88/whisperer/releases/latest) has a `.dmg` for Macs with Apple silicon. For other systems, [build from source](building.md).

The app is not notarized by Apple, so macOS may block it the first time. If it does, try to open it once, then go to **System Settings → Privacy & Security** and choose **Open Anyway**.

There is no automatic updater. Install a newer release over the old one.

## Transcribe a file

1. Open **Settings → Manage models** and download a [model](models.md).
2. On **Transcribe**, pick the language and choose one or more files.
3. Press **Transcribe**. The result can be copied or exported, and is kept in **History**.

## Where data is stored

Models, settings, history and the log file are in the `whisperer` folder:

| System | Folder |
|---|---|
| macOS | `~/Library/Application Support/whisperer` |
| Windows | `%appdata%\whisperer` (models: `%localappdata%\whisperer`) |
| Linux | `~/.config/whisperer` (models: `~/.local/share/whisperer`) |

**Settings → Uninstall** removes this data.

## Command line

```bash
/Applications/Whisperer.app/Contents/MacOS/whisperer \
  --model ggml-tiny.bin --file audio.wav --format srt --write audio.srt
```

`--model` takes a full path or the name of a file in the models folder. Formats are `srt`, `vtt` and `txt`. Run with `--help` for all options.

On a Linux server without a display, run it through `xvfb-run`.

## HTTP server

In builds with the `server` feature:

```bash
/Applications/Whisperer.app/Contents/MacOS/whisperer --server --host 127.0.0.1 --port 3022
```

API documentation is then at <http://127.0.0.1:3022/docs>. Without `--host`, the server listens on all network interfaces and has no authentication.
