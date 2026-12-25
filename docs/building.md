# Build from source

## Requirements

- [Bun](https://bun.sh/)
- [Rust](https://www.rust-lang.org/tools/install)
- [CMake](https://cmake.org/download/)
- Clang

**macOS:** install Xcode or its command line tools for Clang, then:

```bash
brew install cmake wget
```

**Windows:** install LLVM into `C:\Program Files\LLVM` (or set `LIBCLANG_PATH`), then:

```powershell
winget install -e --id JernejSimoncic.Wget
winget install -e --id 7zip.7zip
```

**Linux:** the pre-build script installs the packages it needs with `apt`.

## Build

Run from the repository root:

```bash
bun scripts/pre_build.js
```

This downloads FFmpeg into `desktop/src-tauri/ffmpeg` (macOS and Windows) and prints any variables to set. The download can be slow. On macOS:

```bash
export FFMPEG_DIR="$PWD/desktop/src-tauri/ffmpeg"
cd desktop
bun install
bunx tauri build
```

The result is in `target/release/bundle`. To build only the macOS app, without a `.dmg`, add `--bundles app`. For development, run `bunx tauri dev`.

The Whisper source is included in [`vendor/whisper-rs`](../vendor/whisper-rs/VENDORED.md), because the repositories it came from were deleted.

## Optional features

Add these with `bunx tauri build --features "<name>"`:

| Feature | Adds | Before building |
|---|---|---|
| `server` | HTTP server | |
| `vulkan` | Vulkan GPU support | `bun scripts/pre_build.js --vulkan` (on Windows, run it once as administrator) |
| `cuda` | Nvidia GPU support | Install the [CUDA toolkit](https://developer.nvidia.com/cuda-downloads) and set `CUDA_PATH` |
| `rocm` | AMD GPU support, Linux only | Install [ROCm](https://rocm.docs.amd.com/) and set `ROCM_VERSION` |
| `openblas` | Faster CPU transcription | `bun scripts/pre_build.js --openblas` |
| `diarization` | Speaker detection (experimental) | See below |

For older CPUs without AVX, set `WHISPER_NO_AVX`, `WHISPER_NO_AVX2`, `WHISPER_NO_FMA` and `WHISPER_NO_F16C` to `ON`.

### Speaker detection

Speaker detection runs [`scripts/diarize.py`](../scripts/diarize.py) with `python3`. The app looks for the script relative to the folder it was started from, so it only works when started from the repository root.

1. Install the packages: `pip install pyannote.audio torch torchaudio`
2. Accept the conditions for [segmentation-3.0](https://huggingface.co/pyannote/segmentation-3.0) and [speaker-diarization-3.1](https://huggingface.co/pyannote/speaker-diarization-3.1).
3. Create a HuggingFace [token](https://huggingface.co/settings/tokens) with read access. Set it as `HUGGINGFACE_TOKEN`, or put `HUGGINGFACE_TOKEN=<token>` in a `.env` file in the repository root.
4. Test the script: `python3 scripts/diarize.py samples/multi.wav --no-gpu`

## Test and lint

The core tests need a tiny model in the repository root and `ffmpeg` on the `PATH`:

```bash
curl -LO https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin
cargo test -p whisperer_core --release -- --nocapture
```

```bash
cargo fmt
cargo clippy
cd desktop && bun run lint && bun run build
```

New test audio should be 16 kHz mono:

```bash
ffmpeg -i in.wav -ar 16000 -ac 1 -c:a pcm_s16le out.wav
```

## Release

1. Set the same version in `desktop/package.json`, `desktop/src-tauri/Cargo.toml` and `desktop/src-tauri/tauri.conf.json`, add it to the [changelog](changelog.md), and commit.
2. [Build](#build) on each platform you release for, since Tauri builds for the system it runs on. The published builds include the HTTP server: `bunx tauri build --features "server"`.
3. Push the commit, then create a pre-release with the installers from `target/release/bundle`, for example `gh release create v1.2.0 --prerelease --title v1.2.0 <files>`.
4. Check the pre-release, then publish it.
