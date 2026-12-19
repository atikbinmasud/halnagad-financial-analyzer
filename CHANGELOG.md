# Changelog

## 1.1.0 (2026-12-19)

### Fixed
- **The app no longer shuts down when its window is minimised.** After about 5 minutes in the background, Edge and Chrome slow the page's timers to about once a minute. The host (`Halnagad.exe`, `halnagad.py`) then stopped receiving heartbeats for more than 30 seconds and exited, so the restored window no longer worked. The hosts now allow 150 seconds, start the app window with background throttling off, and the page sends a heartbeat as soon as it becomes visible again.
- **"Save current" no longer says "Saved" when it did not save.** If storage on the PC is full, you now get an error. Saving the same company and period again now says "Updated". If the 50-company limit drops an older entry, the message names it.
- The Windows build script now copies the offline assets correctly when the path has a drive letter.

### Added
- **Your edits are protected.** If you have typed or corrected figures, you are asked before they are replaced by a new import, a pasted statement, a sample, a saved company, a case file, an entity change or an OCR run. Saving the company or exporting a case file counts as saving. Adding years keeps your edits.
- Removing a saved company asks for confirmation first.
- Opening a case file checks its structure and fills in a missing company name or period labels.
- The version number is shown in the sidebar.
- CI (tests and web build on every push) and a tag-triggered release workflow that builds `Halnagad.exe` and the Linux bundle.
