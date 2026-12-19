# Changelog

All notable changes to Nota are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.13.0] - 2026-12-19

### Added

- Added AI recording titles. Choose a fast text model under 语音转写 → 录音标题
  and turn on "转写完成后自动生成标题" to rename recordings that still have
  their default name after transcription, or use "AI 生成标题" on any
  transcribed recording. A short transcript excerpt without speaker labels is
  sent to the model's provider, and every generated title can be undone from
  its notification. Imported and manually renamed recordings are never
  renamed automatically. While a title is being generated, a spinner appears
  next to the recording's title in the list and the detail header, and the
  new title is briefly highlighted when it arrives.

- Added a meeting end point for recordings that kept running after the
  meeting. Choose "End meeting here" on a transcript sentence to hide every
  later sentence from the transcript view, copy and export, speaker
  management, and new AI documents. The audio and stored transcript are not
  changed, and "Restore all" or the undo toast brings everything back.

- Added transcription of recordings longer than two hours with Alibaba Cloud
  DashScope. Nota splits the recording locally at pauses, without re-encoding,
  into segments of at most 115 minutes, transcribes them one after another,
  and merges the result. Speaker labels are numbered separately per segment;
  give the same person's labels the same name in speaker management to merge
  them. Interrupted jobs resume without resubmitting finished segments.

- Added a persistent floating recording card with a sound-reactive fine
  waveform and elapsed time. Successful recording moves the main window to
  the tray after the card is ready; the card supports pause/resume, stop and
  save, reopening the main window, and dragging above the taskbar.
- Added persistent hiding of recording-source applications by executable
  filename, with inline hide actions, undo, and add/restore management in
  Recording and saving settings. Hiding a source never interrupts an active
  recording or changes the scope of system-audio capture.

### Changed

- Replaced the separate transcription and AI document service lists with one
  "模型供应商" settings page. A provider holds the endpoint and API key once
  and owns any number of speech and text models, so one Alibaba Cloud Model
  Studio key can serve both transcription and AI documents. 语音转写 and AI 文档
  now only choose a default model, and the AI generation dialog chooses from
  saved text models instead of accepting a free-text model ID. Existing
  services are migrated automatically, one provider and one model each, and
  the database is backed up first. A model or provider that a feature or a
  running job still uses can no longer be deleted.

- Transcript sentences now highlight on hover and keyboard focus, and their
  timestamps show a play icon and stronger colors on hover, focus, and press.
  Timestamp buttons are announced as "play from" the given time.

- Widened the AI document reading area from about 600 px to 960 px so
  documents use more of wide and high-resolution displays.
- The AI document toolbar now has separate "New AI document" and "Create new
  version" actions instead of inferring the outcome from the selected
  template. Reusing a template such as Meeting summary creates a separate
  document with a de-duplicated title.

### Removed

- Removed the "AI revise" action. To get another version of a document, use
  "Create new version", which regenerates from the current transcript with
  updated meeting context and document requirements. Versions created by
  earlier revisions remain available.

### Fixed

- Fixed silent microphone audio and an inactive microphone meter when
  recording all system audio before any application starts playback.

- Renaming a recording to the name of another recording no longer replaces
  that recording's audio file; Nota now reports that the name is taken.
  Renaming is also refused while the recording is being transcribed, so a
  resumed job can still find its audio.
- Made quiet speech visible in recording meters and the floating waveform
  through a shared logarithmic display range, and retained short audio
  activity between display updates without changing recorded audio.
- Allowed transcription of saved meetings while another meeting is recording,
  including resumed jobs and legacy audio chunks. Local queued jobs now show
  their waiting state instead of claiming that upload or server processing
  has already started.

## [0.12.0] - 2026-11-16

### Added

- Added persistent recording/version-local speaker names that do not create
  global people, with explicit per-speaker opt-in for reusable voiceprints.
- Added editable Alibaba Cloud Model Studio (DashScope) API roots for speech
  transcription, including workspace-specific `*.maas.aliyuncs.com` domains
  with HTTPS and trusted-host validation.

### Changed

- Restored neutral recording-list interaction surfaces: translucent white on
  hover and solid white for selected or context-menu target rows.
- Restored Nota's shared warm-neutral color palette while preserving those
  neutral recording-list interaction states.
- Renamed the speech-provider label from “阿里云千问（DashScope）” to
  “阿里云百炼（DashScope）”.

### Fixed

- Fixed prolonged-silence reminders appearing while only the local microphone
  was active. Either the selected application or an enabled microphone now
  resets the silence timer and dismisses an existing silence reminder.
- Fixed recording crashes when echo cancellation reset a converged filter
  from 13 partitions to 12 after a render-buffer overrun or echo-path change.
- Fixed audio imports failing after reaching 100% when a resampled file ended
  on an exact 4,096-frame block boundary, including affected M4A recordings.

## [0.11.0] - 2026-09-16

### Changed

- Refined the recording library into compact two-line rows with regular-weight
  truncated titles, trailing semantic status badges, flatter selection,
  subtle inset separators, quieter progressive quick-play actions, a narrow
  scrollbar, and playback controls free of the redundant persistent
  network-use reminder. Refreshed the shared neutral palette to cleaner white
  and cool-neutral surfaces with stronger secondary-text legibility.

## [0.10.0] - 2026-09-15

### Added

- Added local Windows application icons to the recording-source selector, with
  a keyboard-accessible two-line target list and a neutral fallback when an
  application does not expose an icon.
- Added local PDF export for completed AI document versions, preserving Nota's
  Markdown typography, tables, code blocks, and syntax highlighting without
  contacting a network service, with an optional success-toast action that
  reveals the exported file in Windows Explorer. The first Markdown H1 supplies
  both the suggested filename and the PDF document title.

### Changed

- Simplified the AI document toolbar with bounded document/version selectors,
  icon-only revision and copy actions, generation details in the overflow menu,
  and one generation dialog for both new templates and new versions of an
  existing template.
- Reorganized recording details into a full-height reading workspace with a
  compact contextual toolbar, document/version selectors, bottom audio player,
  a collapsible recording list controlled from the left of the detail title,
  and an on-demand generation-details drawer. Existing
  generation, regeneration, AI revision and transcription dialogs retain their
  fields and behavior.

### Fixed

- Unified the sidebar and tray with Nota's packaged application icon. Idle
  shows the app mark; recording adds a lower-right red badge, while pause and
  capture warnings retain distinct status badges and existing tray controls.
- Unified AI generation close and JSON disclosure icons with Lucide. Generation
  dialogs and the details drawer now support backdrop dismissal without closing
  on text-selection drags; generation submission consistently blocks dismissal.
- Kept AI generation form scrolling inside the rounded dialog shell, with the
  header and actions visible and no scrollbar covering the corners.

## [0.9.0] - 2026-09-02

### Changed

- Rebuilt Settings as a full-height categorized workspace with automatic
  saving for ordinary preferences, dedicated Provider and AI-template
  list/detail managers, and a non-blocking first-run checklist.
- Hotword lists now accept optional `:weight` suffixes with full-width-colon
  compatibility, save-time normalization, structured generation snapshots,
  DashScope weights `1–5` and super-hotword `50`, and explicit disclosure when
  Nota Server ignores weights.

### Fixed

- Fixed Windows development startup when a stale generated Vite configuration
  caused the frontend watcher to monitor locked Rust build DLLs.

## [0.8.0] - 2026-08-25

### Added

- Added a local hotword library with reusable lists, generation-scoped
  snapshots, manual and automatic transcription selection, DashScope inline
  vocabulary, and Nota Server Paraformer/Nano support.

- Added Alibaba Cloud DashScope whole-meeting transcription with temporary
  Ogg upload, asynchronous task recovery, anonymous speaker separation,
  sentence timestamps, and a fixed two-hour safety limit.
- Added generation-scoped ASR Provider capabilities so historical transcripts
  retain the correct speaker and voiceprint behavior after the default
  Provider changes.
- Added transcription version history. Retranscription now preserves previous
  completed results, and recording details can switch between FunASR,
  DashScope, and other completed generations.

### Changed

- Renamed the recording action to **Manage speakers** and kept manual names
  and representative playback available when a cloud transcription Provider
  does not support Nota voiceprint analysis.

## [0.7.0] - 2026-08-22

### Added

- Added a bilingual contribution guide covering privacy-safe fixtures,
  architecture boundaries, focused pull requests, and proportionate checks.
- Added generated third-party notices, a CycloneDX SBOM, an MPL dependency
  source archive, and license files in both Windows distribution formats.

- Added privacy-safe local diagnostic event logs for recording, audio recovery,
  imports, ASR, and LLM generation, with typed metadata, correlation IDs, UTC
  timestamps, bounded rotation, and no automatic upload.
- Added a **Diagnostics and logs** Settings entry that opens Nota's local log
  directory without changing saved settings.
- Added a selected-application reminder after three continuous minutes without
  audible output. The reminder describes prolonged silence rather than
  claiming the meeting ended, pauses its timer with recording, and re-arms only
  after application audio returns.

### Changed

- Added an always-reported pull-request gate that runs only the frontend,
  native, and dependency checks affected by changed paths, allowing `main`
  protection without making documentation-only changes run application builds.
- Split contribution CI into path-scoped frontend, native, and dependency
  compliance checks, while keeping executable and installer builds exclusive
  to tagged releases.
- Made generated dependency inventories and SBOM component ordering independent
  of the host locale and installed-package repository metadata for reproducible
  local and CI verification.
- Standardized locked frontend dependency downloads and CI installs on the
  official npm registry for reproducible public builds.
- Added locked dependency license policy gates for Rust, production npm, and
  the vendored libopus snapshot; release packaging now fails on stale or
  missing compliance artifacts.

- Licensed Nota under the MIT License with copyright held by `kwp-lab`.
- Replaced speculative meeting-ended detection with a capture-health reminder
  shown only when selected-application audio capture cannot be rebuilt for 15
  continuous seconds; successful recovery dismisses it automatically.

### Fixed

- Updated the Vite build chain's transitive PostCSS and nanoid dependencies to
  patched releases, clearing the known npm security advisories.
- Prevented screen sharing, window/PID changes, minimization, and silence from
  being interpreted as evidence that a meeting ended; prolonged silence is
  reported only as an observable audio condition.

## [0.6.0] - 2026-08-12

### Added

- Added per-version AI generation details with request/response JSON tabs,
  collapsible syntax highlighting, copy actions, and normalized input/output
  token usage. New versions retain credential-free request and successful raw
  response snapshots locally; older versions show an explicit unavailable
  state.
- Added a two-tab AI generation dialog with a wrapping, read-only preview of
  the exact Responses or Chat Completions request body, one-click copying, and
  a shared local input-token estimate powered by `tokenx`.
- Added offline, multi-file import for MP3, M4A, WAV, and FLAC phone or
  external recordings, with local progress, cancellation, per-file failures,
  exact-file duplicate detection, and immediate access to playback,
  transcription, speaker management, and AI documents.

### Changed

- Replaced Nota's handwritten input-token character heuristic with
  provider-aware `tokenx` estimation over the model-visible request fields;
  actual usage reported by the configured provider remains authoritative.
- Imported media is decoded locally and normalized to a Nota-managed 48 kHz
  mono Ogg Opus copy without FFmpeg; deleting the Nota recording does not
  modify the originally selected file.

### Fixed

- Reloaded the detail audio player after a recording rename moves its managed
  Ogg path, instead of retaining an unsupported stale source until another
  recording is selected.

## [0.5.0] - 2026-08-11

### Added

- Added Markdown-first AI meeting documents for completed transcripts, with
  meeting summaries, action items, speaker summaries, and speaker-grouped
  stand-up action items.
- Added configurable Responses API and OpenAI-compatible Chat Completions LLM
  providers, configurable input/output budgets, connection testing, and model
  discovery.
- Added custom AI templates, three context layers, immutable generation
  snapshots, and document/version selectors for create, regenerate, and revise
  workflows.
- Added a selected-meeting-target exit reminder: after a ten-second recovery
  window, Nota shows a portable-compatible Tauri decision prompt and highlights
  the tray so the user can explicitly continue recording or stop and save.
- Added session-scoped microphone switching during an active recording,
  including explicit device selection, a switching state, and the option to
  disable only the current recording's microphone without splitting the Ogg.

### Changed

- Standardized the client visual language with Fluent-inspired Nota design
  tokens for typography, semantic colors, spacing, shape, elevation, control
  sizing, and motion, including consistent 12 px tooltips, 14 px menus, and a
  shared compact action-button treatment for dense document toolbars.
- Every successful AI generation now creates a new shareable Markdown file;
  external edits remain authoritative, moved files are reported and can be
  identity-checked for relinking, and recording deletion preserves AI files by
  default.
- AI document commits now use no-replace atomic moves, cancellation is checked
  at the final commit boundary, incomplete model responses are rejected, and
  optional deletion verifies each Markdown file's embedded Nota identity.
- Long AI Markdown previews now scroll inside the document body, version actions
  explicitly state that they create a new version without overwriting, and new
  generations follow the currently configured Markdown root while Explorer
  selects the exact version file.
- Icon-only controls now use a consistent accessible Radix tooltip on hover and
  keyboard focus instead of the browser's unstyled native title popup.
- Meeting-window disappearance is detected even when an application keeps its
  meeting engine resident for warm-up. Continuing preserves the existing
  recording and capture state and suppresses repeat prompts until that target
  recovers and disappears again. The decision prompt now sizes itself to its
  rendered content across DPI and accessibility-text settings while remaining
  anchored above the taskbar.
- Microphone handoff now starts the replacement before committing it, rejects
  late packets from the previous device, preserves the meeting-audio buffer,
  inherits pause state, and reconverges echo cancellation after each switch.

### Fixed

- Fixed a microphone selected while recording was paused remaining inaudible
  after resume by initializing the replacement in a validated paused state and
  resetting the mixer before accepting resumed audio packets.

## [0.4.0] - 2026-08-06

### Added

- Added per-transcription FunASR speaker-count controls: manual jobs default to
  automatic detection or accept a known 1–64 count, while automatic jobs remain
  fully automatic and OpenAI-compatible providers keep their one-click flow.
- Added a custom recording-list context menu with rename, recycle-bin, and
  permanent-delete actions matching the recording detail menu.
- Added **Open containing folder** to the recording-list context menu while
  keeping the recording-detail overflow menu focused on its existing actions.
- Added explicit post-transcription speaker identification with bounded
  CAM++ sample extraction, conservative local voiceprint matching, a preview
  and name-confirmation dialog, and generation-scoped meeting assignments.
- Added a local **Voiceprints** workspace for choosing an independent Nota ASR
  Server, replaying available source segments, renaming participants, and
  deleting participants or individual samples.
- Added continuous speaker management from clickable transcript labels, with
  stable assignment prefill and multiple representative utterances per speaker.

### Changed

- Preserved conservative deterministic speaker clusters returned by updated
  Nota ASR Servers, allowing multiple anonymous labels to resolve to one local
  participant instead of requiring unsafe cross-window speaker merges.
- Clarified that a manually supplied speaker count is a safety target and may
  return additional anonymous speakers rather than force weakly similar people
  into one label, using the same server-side safety line as automatic mode.
- Accepted finer meeting-wide speaker turns returned by updated Nota ASR
  Servers for SenseVoice and Fun-ASR-Nano while keeping the batch protocol,
  local transcript schema, and existing completed recordings unchanged.
- Persisted the selected FunASR speaker count with each transcription
  generation so cancellation, restart, resume, and expired remote-job
  recreation preserve the original clustering safety target.
- Made `package.json` the unified contributor command entry point, separated
  frontend-only hooks from full Tauri development and build commands, and
  added explicit project-check, raw executable, and Windows release commands.
- Changed hosted Windows CI to manual dispatch so routine pull requests and
  main-branch pushes rely on the required local `npm run check`; tagged release
  builds remain automatic.
- Changed transcript copying and TXT export to share one formatter that
  includes provider speaker labels as `speaker_N：text` lines when available.
- Extended the successful TXT export notification with an eight-second
  **Open folder** action.
- Resolved confirmed participant names consistently in transcript details,
  clipboard copying, and TXT export while preserving raw `speaker_N` values.
- Changed voiceprint enrollment and preview to use CAM++ multi-candidate purity
  analysis, ignore short or mixed-speaker turns, and keep speakers without a
  sufficiently clean sample available for preview and meeting-local naming
  without saving a polluted reusable voiceprint.
- Kept the recording-detail player and transcription action bar visible while
  the transcript scrolls, and standardized segment timestamps as zero-padded
  `HH:MM:SS` values.
- Changed speaker management to open without a server request, start CAM++
  analysis only after an explicit action with a selected extraction service,
  prioritize unresolved speakers, and preserve user edits when late suggestions
  arrive.
- Separated meeting-name saves from biometric enrollment: voiceprint storage is
  now an optional, default-off choice after successful analysis.

### Fixed

- Made speaker-assignment saves incremental so a later partial confirmation no
  longer erases names confirmed in an earlier pass.
- Added hover, active color, pause icons, and range-end cleanup to clean and
  representative speaker previews so the playing sample is always visible.
- Simplified the speaker-manager header, promoted analysis actions to visible
  secondary buttons, added close-button and backdrop dismissal behavior, and
  kept a compact action footer visible when the application window is short.
- Closed recording action menus before destructive operations and stopped
  successful deletion of the selected recording from automatically opening
  the next recording; Nota now shows an explicit success notification and an
  empty detail state instead.

### Removed

- Removed the built-in pre-recording participant-notification prompt, its IPC
  fields and backend guard, and all acknowledgement storage from the current
  schema and runtime code. Legacy database rows, if present, remain inert.

## [0.3.0] - 2026-07-31

### Added

- Added resumable whole-meeting FunASR jobs with server-side window recovery,
  meeting-wide speaker reconciliation, cancellation, resume, and staged
  progress reporting.

### Changed

- FunASR now uploads the original Ogg recording through Nota ASR Server batch
  protocol v1; OpenAI-compatible providers retain the existing local WAV chunk
  workflow.
- Changed the tray icon so a single left-click restores and focuses Nota,
  while right-click continues to open the context menu.
- Redesigned global notifications as accessible, tone-aware light cards with
  restrained colors, icons, and motion.
- Updated the development and CI toolchain to Node.js 24.18.0 LTS and npm
  11.16.0, with the Node version shared through `.nvmrc`.

### Fixed

- Made successful and informational notifications dismiss automatically
  after three seconds while keeping warnings and errors visible until closed.
- Surfaced recording faults received after startup and deduplicated repeated
  snapshots of the same fault.
- Fixed local Windows release builds so they use the npm version pinned in
  `package.json` instead of depending on the globally installed npm version.

## [0.2.0] - 2026-07-29

### Added

- Added a dedicated recording library with search, playback, file management, and transcription status.
- Added a transcript workspace with timestamp seeking, provider-supplied speaker labels, full-text copying, and TXT export.
- Added optional speech-to-text through configurable FunASR and OpenAI-compatible providers.
- Added provider connection testing, model discovery, visible loading states, and inline success, warning, and error feedback.
- Added resumable transcription for long recordings using temporary 16 kHz mono WAV chunks with overlap-aware result merging.
- Added persistent transcription jobs, completed chunks, provider snapshots, and results to the local SQLite database.
- Added automatic transcription as an explicit opt-in setting.
- Added an About section showing the current application version and platform information.

### Changed

- Reworked the main interface into three consistent workspaces: Recorder, Recordings, and Settings.
- Moved Settings from a modal dialog into a full-height, independently scrollable workspace.
- Moved recent recordings out of the recorder screen and into the recording library.
- Made first-run setup non-blocking and kept recording controls available while browsing other workspaces.
- Changed the participant-notification reminder to appear only before the first recording.
- Changed saved API keys to use a standard masked password field; clearing the field and saving now removes the stored key.
- Added executable names to application capture targets, for example `[chrome.exe]: Google Meet`.
- Added the resolved Windows device name beside “Follow default device” selections.
- Changed tray behavior so a double left-click opens the window and a right-click opens the menu.
- Added separate tray actions for starting application recording and starting system recording.

### Fixed

- Fixed the recording history list so large libraries scroll independently from the transcript pane.
- Fixed application capture regressions that could produce microphone-only recordings.
- Fixed system capture and microphone instability when both streams use Bluetooth audio devices.
- Improved Bluetooth microphone jitter buffering and concealment of discontinuous packets.
- Improved microphone gain and reduced speech distortion caused by buffer underruns.
- Fixed recording finalization paths that could hang when stopping a meeting recording.
- Fixed provider tests and model discovery using stale saved values instead of the current unsaved form.
- Fixed connection-test and model-discovery feedback being hidden behind the former Settings modal.

## [0.1.1] - 2026-07-25

### Added

- Published the first downloadable GitHub release with an NSIS installer, portable ZIP, and SHA-256 checksums.

### Fixed

- Pinned the npm toolchain used by release builds to make GitHub Actions packaging reproducible.

## [0.1.0] - 2026-07-25

### Added

- Added selected-application recording through Windows process-loopback capture.
- Added system-wide recording through WASAPI endpoint loopback.
- Added independent microphone capture with device selection and default-communications-device following.
- Added local echo cancellation, clock alignment, drift correction, mixing, and peak limiting.
- Added compact 48 kHz mono Ogg Opus output without FFmpeg or a virtual audio device.
- Added crash-safe partial recording files, Ogg page recovery, and cross-volume finalization.
- Added recovery for device changes, USB disconnections, Bluetooth mode switches, and temporary process interruptions.
- Added pause, resume, stop-and-save, tray controls, and configurable global shortcuts.
- Added recording playback, rename, reveal-in-folder, recycle-bin deletion, and permanent deletion.
- Added local SQLite settings and recording indexes, rotating technical logs, and disk-space safeguards.
- Added Windows 11 x64 NSIS and portable packaging scripts.
- Added GitHub Actions workflows for continuous integration and tagged Windows releases.
- Added English and Simplified Chinese README documentation.

[Unreleased]: https://github.com/kwp-lab/nota/compare/v0.13.0...HEAD
[0.13.0]: https://github.com/kwp-lab/nota/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/kwp-lab/nota/compare/8f70b3eeb069a74204c6b32488f28a8500a99074...v0.12.0
[0.11.0]: https://github.com/kwp-lab/nota/compare/c08ed24def3f62e66141a27cadf9978e3101f462...8f70b3eeb069a74204c6b32488f28a8500a99074
[0.10.0]: https://github.com/kwp-lab/nota/compare/1a2dd2af4a40c11f10b1c32759a8b24732e5ee31...c08ed24def3f62e66141a27cadf9978e3101f462
[0.9.0]: https://github.com/kwp-lab/nota/compare/2ef742f7f9539ae41f0f1678cb1a72ada227b6ba...1a2dd2af4a40c11f10b1c32759a8b24732e5ee31
[0.8.0]: https://github.com/kwp-lab/nota/compare/v0.7.0...2ef742f7f9539ae41f0f1678cb1a72ada227b6ba
[0.7.0]: https://github.com/kwp-lab/nota/compare/069d067d016282ae7a9ca24a360fcc64a7b4155b...v0.7.0
[0.6.0]: https://github.com/kwp-lab/nota/compare/9dca2a84e556bf813f98beb0bab82ab5c5eb6295...069d067d016282ae7a9ca24a360fcc64a7b4155b
[0.5.0]: https://github.com/kwp-lab/nota/compare/526ae588227869b930c6bd78aa54bfaa36c52a31...9dca2a84e556bf813f98beb0bab82ab5c5eb6295
[0.4.0]: https://github.com/kwp-lab/nota/compare/v0.3.0...526ae588227869b930c6bd78aa54bfaa36c52a31
[0.3.0]: https://github.com/kwp-lab/nota/compare/v0.1.1...v0.3.0
[0.2.0]: https://github.com/kwp-lab/nota/compare/v0.1.1...a9091aaca969bf901e30d32ed55affe43f5efe2a
[0.1.1]: https://github.com/kwp-lab/nota/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/kwp-lab/nota/releases/tag/v0.1.0
