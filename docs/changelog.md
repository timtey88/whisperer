# Changelog

## 1.2.0 (2026-12-24)

- Transcribe several files, one after another. Choosing more than one file used to open an empty page
- Fix canceling a transcription from the History page
- Fix history entries being lost when two were saved at the same moment
- Restore the deleted Whisper dependencies so the app builds again
- Fix builds with speaker detection enabled
- Send bug reports to the right repository
- Use `whisperer://` instead of `vibe://` for app links
- Remove the `--diarize` command line options, which never detected speakers
- Remove leftover recording, URL download and unused voice model files

## 1.1.0 (2025-08-11)

- Add transcription history
- Remove audio recording and the microphone permission

## 1.0.0 (2025-08-11)

- First release as Whisperer, a fork of [Vibe](https://github.com/thewh1teagle/vibe)
