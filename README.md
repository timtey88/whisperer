<p align="center">
  <img width="96" alt="Whisperer logo" src="./design/logo.png" />
</p>

<h1 align="center">Whisperer</h1>

<p align="center">Transcribe audio and video on your own computer, fully offline.</p>

Whisperer is a desktop app that turns audio and video files into text with OpenAI's Whisper model. Transcription runs on your device, so your files are never uploaded. The app only needs the internet to download a model.

## Features

- Transcribe common audio and video formats
- Export as SRT, VTT, TXT, HTML, PDF, DOCX or JSON
- Browse and reopen past transcriptions in History
- Download and manage Whisper models in the app
- GPU acceleration: Metal and Core ML on macOS, Vulkan or CUDA on Windows and Linux
- Command line and optional HTTP server
- Experimental speaker detection in custom builds

## Get started

1. [Install the app](docs/install.md), or [build it from source](docs/building.md).
2. Open **Settings → Manage models** and download a [model](docs/models.md).
3. On **Transcribe**, choose one or more files and press **Transcribe**.

## Documentation

- [Install and use](docs/install.md)
- [Models](docs/models.md)
- [Build from source](docs/building.md)
- [Troubleshooting](docs/debug.md)
- [Changelog](docs/changelog.md)

## Credits

Whisperer is a fork of [Vibe](https://github.com/thewh1teagle/vibe) by thewh1teagle. It is built with [Whisper](https://github.com/openai/whisper), [whisper.cpp](https://github.com/ggml-org/whisper.cpp), [whisper-rs](https://github.com/tazz4843/whisper-rs), [Tauri](https://tauri.app/) and FFmpeg builds from [avbuild](https://github.com/wang-bin/avbuild).

## License

[MIT](LICENSE)
