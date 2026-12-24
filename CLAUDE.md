# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Whisperer is a desktop app that transcribes audio and video files offline with OpenAI's Whisper model. It is a fork of Vibe.
- **Core** (`core/`): Rust library for audio processing and transcription, using whisper.cpp through `whisper-rs`
- **Backend** (`desktop/src-tauri/`): Rust with Tauri 2
- **Frontend** (`desktop/src/`): React, TypeScript, Vite, Tailwind CSS and daisyUI

## Common Commands

Full setup, features and the release process are in `docs/building.md`.

```bash
# Once, from the repository root: download FFmpeg (macOS needs wget)
bun scripts/pre_build.js

# From desktop/
bun install
bunx tauri dev                    # run the app
bunx tauri build --bundles app    # macOS app only
bun run build                     # type-check and build the frontend
bun run lint

# From the repository root (tests need ggml-tiny.bin there and ffmpeg on the PATH)
cargo test -p whisperer_core --release -- --nocapture
cargo fmt
cargo clippy
```

On macOS, set `FFMPEG_DIR` to `desktop/src-tauri/ffmpeg` before building.

## Development Workflow

### Code Change Process
**IMPORTANT**: Always follow this workflow for any changes made in this repository:

1. **Make Changes**: Implement the requested modifications
2. **Clean Up Code**: Run linting and formatting after changes
3. **Always Commit**: Commit ALL changes regardless of errors or incomplete state
4. **Maintain History**: Every attempt should be committed for complete traceability

### Commit Requirements
All commits must include:
- **Summary**: Brief description of what was changed
- **Description**: Detailed explanation including:
  - What was changed and why
  - Any issues encountered
  - Next steps if incomplete
  - Reference to related issues or requirements

### Commit Message Format
```
Brief summary of changes

Detailed description explaining:
- What was changed and why
- Any issues encountered
- Next steps if incomplete

🤖 Generated with Claude Code

Co-Authored-By: Claude <noreply@anthropic.com>
```

### Code Quality Steps
After making changes, always run:
- `bun run lint` - Fix TypeScript/JavaScript linting issues (from desktop/ directory)
- `cargo fmt` - Format Rust code
- `cargo clippy` - Fix Rust linting issues
- Apply consistent code formatting
- Clean up unused imports, variables, or code
- Ensure code follows project conventions

### Why This Workflow
- Creates complete audit trail of all development efforts
- Allows tracking of failed attempts and partial implementations
- Maintains code quality while preserving development history
- Enables easy rollback and understanding of what was tried

## Git Branching

All work happens on `main`. Tag releases with semantic versions, such as `v1.2.0`.

## Architecture Overview

### Core (`core/src/`)
- `transcribe.rs` - Transcription with whisper.cpp
- `audio.rs` - Finds FFmpeg and converts input to 16 kHz WAV
- `downloader.rs` - Model downloads
- `transcript.rs` - Transcript formatting (SRT, VTT, text, JSON)
- `config.rs` - Transcription options
- `diarization.rs` - Speaker detection through `scripts/diarize.py` (`diarization` feature)

### Backend (`desktop/src-tauri/src/`)
- `main.rs` - Entry point, plugins and the list of commands
- `setup.rs` - App startup and window creation
- `cmd/mod.rs` - Commands called by the frontend; `cmd/diarization.rs` for speaker detection
- `cli.rs` - Command line mode, used when any `--` argument is given
- `server.rs` - HTTP API with Swagger docs at `/docs` (`server` feature)
- `cleaner.rs` - Removes temporary files on exit, and app data on reset or uninstall

### Frontend (`desktop/src/`)
- `App.tsx` - Routes
- `pages/` - `home`, `history`, `models`, `model-options`, `settings`
- `components/` - Shared UI
- `providers/` - React contexts for preferences, transcription and history
- `lib/` - Helpers and the model list

### Things to know
- `vendor/whisper-rs` is a copy of deleted upstream repositories. Don't format or edit it; see its `VENDORED.md`.
- Use `bun.lock` for the frontend. There is no `package-lock.json`.
- A new backend command must be added to the list in `main.rs`; plugin permissions are in `capabilities/main.json`.
- App data is in the `whisperer` folder of the system's app data directory.
- Speaker detection is experimental and off by default. It needs Python with `pyannote.audio` and a HuggingFace token in `HUGGINGFACE_TOKEN` or `.env`.
- Release workflows in `.github/workflows/` are started by hand with a tag.
