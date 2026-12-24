# Troubleshooting

1. Try the sample file [`samples/single.wav`](../samples/single.wav). If it works, the problem is probably your file.
2. Try another [model](models.md), such as `ggml-tiny.bin`.
3. Turn off **Use GPU** in **Settings**.
4. Read the log, `log.txt`, in the [app's data folder](install.md#where-data-is-stored). It is cleared each time the app closes.

## Run with more logging

macOS:

```bash
RUST_LOG=whisperer=debug,whisperer_core=debug,whisper_rs=debug RUST_BACKTRACE=1 \
  /Applications/Whisperer.app/Contents/MacOS/whisperer
```

Windows (`cmd.exe`, from the install folder):

```bat
set RUST_BACKTRACE=1
set RUST_LOG=whisperer=debug,whisperer_core=debug,whisper_rs=debug
whisperer.exe
```

## Missing DLLs on Windows

- `msvcp140.dll` or `vcomp140.dll`: install [vc_redist.x64.exe](https://aka.ms/vs/17/release/vc_redist.x64.exe)
- `vulkan-1.dll`: install the [Vulkan runtime](https://vulkan.lunarg.com/sdk/home)

## Blank window on Linux

```bash
export WEBKIT_DISABLE_COMPOSITING_MODE=1
```

## Report a problem

Open an [issue](https://github.com/timtey88/whisperer/issues/new?template=bug_report.yaml) with your system, the model you used and the log.
