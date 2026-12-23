# Changelog

## 1.3.0 (2026-12-23)

### Added
- **Windows installer.** `Halnagad-Setup.exe` installs Halnagad for your account, with Start menu and desktop shortcuts. No admin rights needed. Saved companies carry over.
- **Automatic updates.** The installed app checks GitHub for a newer version, verifies the download and uses it the next time you open Halnagad. You can turn this off in the tray menu. The portable `Halnagad.exe` still never goes online.
- Every push to `main` is tested, built and published as an update.

## 1.2.0 (2026-12-23)

### Added
- **Stress test.** A new screen shows what happens to a company, bank or MFI when things go wrong. Pick a mild, moderate or severe scenario, or drag the sliders, and the health score, profit, capital, cash and ratios update as you move them. Your saved figures are never changed.
- **How much can it take?** The same screen works out how large each shock has to be before the company makes a loss, the bank's CRAR falls below 10%, or the MFI's OSS falls below 100%.
- The stress test is available in English and Bangla.

### Changed
- The README download links now always point to the latest release.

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
