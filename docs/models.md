# Models

Whisperer uses Whisper models in GGML format (`.bin` files). Larger models are more accurate, but slower and use more memory.

| Model | Size | Good for |
|---|---|---|
| [tiny](https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin) | 78 MB | Quick tests |
| [small](https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin) | 488 MB | Everyday use on modest hardware |
| [medium](https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-medium.bin) | 1.5 GB | Better accuracy |
| [large-v3-turbo](https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin) | 1.6 GB | Best balance of speed and accuracy |
| [large-v3](https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin) | 3.1 GB | Highest accuracy |

More are listed at [ggerganov/whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp/tree/main).

## Add a model

- **In the app:** open **Settings → Manage models** and download one.
- **By hand:** put a `.bin` file in the folder opened by **Settings → Models folder**.

## Faster transcription on macOS

A matching Core ML encoder can speed up transcription on Apple silicon. Download the encoder for your model, for example `ggml-medium-encoder.mlmodelc.zip` for `ggml-medium.bin`, and unzip it next to the `.bin` file. The first run is slow while macOS prepares the encoder.

Without an encoder the log says `failed to load Core ML model`. This is harmless: the app uses Metal instead.
