# Vendored whisper-rs

The app was pinned to `thewh1teagle/whisper-rs` (branch `dev`), which used the
submodule `thewh1teagle/whisper.cpp`. Both repositories were deleted from GitHub,
so a fresh checkout could no longer be built. This folder holds the same commits:

| Part | Commit | Fetched from |
|---|---|---|
| whisper-rs 0.13.1 | `a957d6ae6ef64c4b9c956f2423907c157deb3335` | https://github.com/tazz4843/whisper-rs |
| whisper.cpp | `ca99645e20f45a7904771192122fc79a9871a109` | https://github.com/ggml-org/whisper.cpp |

Left out: git metadata, whisper-rs examples, and every part of whisper.cpp not
listed in `sys/Cargo.toml`'s `include` list.
