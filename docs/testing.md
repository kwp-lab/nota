# Testing and Acceptance

- Status: Accepted
- Last updated: 2026-11-28
- Owners: Nota maintainers
- Related configuration: `package.json`, `src-tauri/Cargo.toml`,
  `.github/workflows/ci.yml`, `.github/workflows/frontend.yml`,
  `.github/workflows/native.yml`, `.github/workflows/compliance.yml`,
  `.github/workflows/pr-gate.yml`

## Standard Verification

The repository-level verification entry point is:

```powershell
npm run check
```

`check` verifies synchronized versions, rejects frontend visual constants that
bypass Nota design tokens, builds and tests the frontend, checks Rust
formatting, runs locked Rust tests, and treats every Clippy warning as an
error. It delegates the Windows-specific orchestration to `scripts/check.ps1`.
This local command is the required routine quality gate. Cloud CI is layered
by changed path so ordinary contributions receive relevant feedback without
paying for an unnecessary full Windows build:

Hotword changes additionally require SQLite CRUD/migration and immutable
snapshot tests, Provider limit tests, DashScope vocabulary serialization,
Nota Server capability compatibility, and a privacy review confirming that
hotword bodies never enter logs or errors. Automated tests must not create
real cloud tasks.

Weighted-hotword changes must additionally cover ASCII/full-width delimiters,
zero and invalid normalization, escaped literal colons, conflicting duplicate
weights, the 50-super-hotword cap, legacy nullable-column migration, legacy
snapshot reads, DashScope default/super serialization, and Nota Server weight
removal.

- frontend source and configuration changes run design-token validation,
  frontend tests, and a web-only production build on Linux;
- Rust and Tauri changes run formatting, locked tests, and Clippy on Windows;
- dependency or legal-artifact changes run the locked license policy gate;
- documentation-only changes run only lightweight change detection and the
  required PR gate; they do not start application checks.

For pull requests, `.github/workflows/pr-gate.yml` detects the affected layers,
calls only those reusable workflows, and always reports one `PR Gate` result
that branch rules can require. The layers also run independently for relevant
pushes to `main`, cancel an older run for the same ref, and support manual
runs. `.github/workflows/ci.yml` remains a manual full-verification fallback.
None of these verification workflows calls `npm run build`, produces
`Nota.exe`, or creates an installer. Only the tag-triggered release workflow
builds distribution artifacts.
The dependency-compliance job caches only the pinned `cargo-about` executable;
a cache miss rebuilds that exact version, and the generator verifies its
version before use.

During focused development, the narrower commands remain available:

```powershell
npm test
npm run test:watch
npm run check:design
npm run build:web
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

Frontend visual changes also require `npm run check:design`; the repository
check runs it automatically. Other frontend changes require `npm test` and
`npm run build:web`. Rust changes require formatting, tests, and Clippy.
Cross-layer, migration, packaging, or release changes require `npm run check`.
`npm run build` is a desktop packaging command, not a substitute for the
verification suite.

Hardware-dependent Rust tests are ignored by default and document their
required devices or environment variables in the test name and ignore message.

## Test Ownership

| Area | Primary tests |
|---|---|
| React behavior and typed rendering | `src/*.test.tsx`, `src/components/*.test.tsx` |
| Settings navigation, autosave, Provider/template editors, and first run | `src/components/settings/*.test.tsx` and `src/App.test.tsx` |
| IPC serialization | `src-tauri/src/models.rs` tests |
| SQLite schema and migrations | `src-tauri/src/storage.rs` tests |
| ASR parsing, capability checks, request construction, chunk merging | `src-tauri/src/asr.rs` tests |
| DashScope policy/upload/task validation and result normalization | `src-tauri/src/asr/providers/dashscope.rs` tests plus ignored manual example |
| Voiceprint candidate planning, clean-range mapping, local matching, and confirmation sessions | `src-tauri/src/voiceprints.rs` tests |
| AI prompt boundaries, provider response parsing, Markdown metadata, version semantics, and SQLite snapshots | `src-tauri/src/ai.rs` and `src-tauri/src/storage.rs` tests |
| Ogg encoding, decoding, and recovery | `src-tauri/src/audio/` tests |
| Audio import decode/resample, journal commit, deduplication, and cleanup | `src-tauri/src/importer.rs` and `src-tauri/src/storage.rs` tests |
| Recording state and idempotent controls | `src-tauri/src/state_machine.rs` tests |
| Tray and controller behavior | `src-tauri/src/controller.rs` tests |
| Release consistency | `scripts/verify-version.ps1` and CI |
| Visual token discipline | `scripts/check-design-tokens.mjs` |

The Nota ASR Server repository owns protocol endpoint, authentication,
server-restart, window-recovery, diarization, and final response contract
tests. Client and server tests complement each other; neither repository should
duplicate the other's internal implementation fixtures.

## Application Capture Target Regression Matrix

Automated coverage must include:

- local PNG icon data crossing Rust/TypeScript IPC without exposing native
  window handles;
- application-icon extraction failure degrading to a neutral UI fallback
  without failing target enumeration or entering the recording-start path;
- selected-target icons, two-line title/executable options, long-text
  truncation, and the retained “未运行” preference state;
- Enter/Space opening, arrow-key navigation, typeahead, Enter selection, Escape
  dismissal, focus restoration, and an accessible name for every option;
- PID rebinding by executable path and no silent switch to another application.

## Recording Library Visual Regression Matrix

Automated coverage and Windows acceptance must include:

- compact two-line rows that keep title, date, duration, and transcription
  state readable without repeating file size or a leading recording icon;
- quick playback exposed on row hover, keyboard focus, selection, and active
  playback, with Space toggling playback while Enter keeps its selection role;
- flat selected, context-menu, processing, completed, and failed states with
  visible focus and no card border or elevation;
- an independently scrolling list with a narrow neutral scrollbar, transparent
  track, and usable forced-colors behavior;
- a playback footer with no persistent network-use note, verified at 100%,
  125%, and 150% Windows scaling and at the 980×640 minimum window size.

## Audio Import Regression Matrix

Automated coverage must include:

- supported-extension validation for MP3, M4A, WAV, and FLAC plus a clear
  unsupported-format error;
- stereo downmix and non-48-kHz resampling into a readable Nota Ogg Opus file;
- resampler finalization with empty, one-frame, partial, and whole 4,096-frame
  tails at 16, 44.1, 48, and 96 kHz, preserving the exact target PCM frame count;
- full decode/encode coverage for whole-block input at 16, 44.1, and 48 kHz,
  verifying a readable non-silent Ogg with the expected duration;
- imported recording origin and source-display metadata across Rust/TypeScript
  IPC;
- exact source-hash deduplication without changing or deleting the original;
- journal ordering, final recording insertion, and journal removal;
- cancellation and per-item failure without discarding earlier completed
  imports;
- recording/import mutual exclusion and visible batch progress/actions;
- imported-recording deletion copy that distinguishes the managed Ogg from the
  original source.

The ignored Rust test
`importer::tests::local_audio_import_commits_playable_ogg_without_changing_source`
accepts `NOTA_TEST_IMPORT_SOURCE` for opt-in local-file acceptance. It uses a
fresh temporary database and output directory, checks successful journal commit
and playback decoding within one 20 ms Opus packet of the recorded duration,
and verifies that the source hash is
unchanged. It never uploads audio, writes to the user's library, or logs source
paths, hashes, or audio content. The source and converted audio are not test
fixtures and must not be committed.

## ASR Regression Matrix

Automated client coverage must include:

- recording-list context menus exposing **Open containing folder** only for
  list items while preserving the three-action detail overflow menu;
- compact recording-detail controls above an independently scrolling transcript,
  with a stable native audio player below the body;
- transcript segment timestamps rendered as zero-padded `HH:MM:SS`, including
  meetings longer than one hour;
- valid batch protocol v1 capability parsing;
- an old FunASR server producing a visible upgrade warning;
- authenticated batch request construction with a stable idempotency key;
- migration of old transcription rows to `legacy_chunks`;
- migration from one-row-per-recording transcription storage to the composite
  generation key, preservation of completed results, current-version pointer
  updates, and completed-version selection;
- persistence of remote job identity and generic progress;
- saved-recording transcription controls remaining available during another
  active recording, with the ASR manager independent of capture state;
- new and resumed local jobs using queued/preparing across all three Provider
  protocols, duplicate rejection, and remote checkpoint preservation;
- local queue presentation without stale upload percentages or server-queue
  claims, while retaining actual upload and server processing presentation;
- FunASR manual speaker-count defaults, 1/64 boundaries, invalid input,
  cancellation, retranscription, and recovery from the persisted snapshot;
- automatic transcription always using automatic speaker detection and the
  OpenAI-compatible path remaining a one-click flow;
- UI rendering for byte upload, server queue, windows, diarization, and
  finalization;
- speaker-sample-analysis capability discovery, repeated multipart upload,
  clean-range validation, and strict response compatibility;
- local matching threshold plus runner-up margin behavior;
- speaker management opening without an analysis request, explicit analysis
  start only with a selected provider, disabled configuration guidance without
  one, late-session cleanup after close, and no overwrite of a dirty or
  persisted selection;
- stable participant-id prefill, unresolved-first ordering, representative
  utterance playback, active preview/pause feedback, range-end cleanup, and
  meeting-local edits from transcript speaker labels;
- name-only saves that never enroll embeddings by default, plus explicit
  optional enrollment for named candidates with reusable embeddings;
  - typed names that create no global people, survive database reopen, remain
    scoped to one recording/version, and clear without altering other mappings;
  - equal local/global text without implicit identity linking, explicit existing
    links, detachment on editing, and independent global rename/delete;
  - mixed batches that enroll only individually checked speakers, default-false
    IPC flags, ineligible/stale/unsupported enrollment rejection, transactional
    rollback, and additive migration preserving legacy zero-sample people;
- incremental assignment upsert and explicit single-speaker clear preserving
  every omitted current-generation assignment;
- raw transcript preservation, generation-scoped assignments, participant
  rename/delete, and voiceprint sample deletion;
- unchanged OpenAI-compatible multipart and response-format fallback behavior;
- Ogg Opus decode coverage for the legacy path.
- DashScope configurable trusted shared/workspace API roots, fixed model,
  `2–100` count, two-hour preflight, HTTPS host validation, sentence/speaker
  normalization, generation snapshot, and completed-checkpoint cleanup;
- DashScope segmentation for recordings over two hours: protocol selection at
  the two-hour boundary, even segment counts, pause-aligned cuts with target
  fallback, the 115-minute bound, lossless page remuxing with pre-roll and
  pre-skip, checkpoint version 2, merge offsets and per-segment speaker
  renumbering, out-of-range timestamps, segment progress fields, and the
  options and progress UI;
- DashScope UI editable API root, fixed model, no model discovery,
  temporary-cloud disclosure,
  automatic-upload wording, and generation-bound voiceprint degradation;
- meeting end point validation, read-time filtering with straddling sentences,
  rebuilt text, hidden counts, restore, persistence across reopen, and the
  transcript row action and end row;
- recording-detail switching between FunASR and DashScope transcript versions,
  including generation-specific text, speaker count, manual assignments, and
  voiceprint availability;
- no real DashScope request in routine automated tests. The opt-in
  `examples/dashscope-filetrans/verify_hotword_effect.py` probe performs a
  paid A/B transcription only when invoked manually; its ignored sample and
  local `.env` stay outside version control;
- selected-application capture failure using a 15-second continuous grace,
  transient-recovery reset, automatic prompt dismissal after successful
  recovery, one alert per uninterrupted failure, session-scoped stale-action
  rejection, and explicit continue/stop actions without capture-scope mutation;
- selected-application recording silence using the `0.001` peak threshold and
  a continuous three-minute delay only when both the application and enabled,
  healthy microphone remain silent; microphone-only, application-only, and
  alternating speech prevent reminders. Cover disabled/disconnected microphone
  exclusion, pause/rebuild/switch timer reset, either-source dismissal and
  re-arming, microphone recovery during application reconstruction, one reminder
  per silent period, and reason-specific prompt rendering;
- active-recording microphone selection, visible switching state, session-only
  disable behavior, failed-switch rollback, authoritative snapshot recovery,
  source-epoch filtering, microphone-only buffer reset, AEC reconvergence, and
  pause-state inheritance without changing the meeting-audio scope;
- AEC processing with deterministic synthetic audio through convergence,
  repeated render-buffer overruns, and subsequent normal processing. Resetting
  the converged filter from 13 partitions to 12 must not panic, and capture
  output must remain finite;

Server-side automated coverage must include:

- idempotent creation and authentication isolation;
- sequential offset and SHA-256 validation;
- upload, processing-window, and final-result restart recovery;
- cancel and resume, including cancellation during a window;
- meeting-wide speaker clustering and overlap midpoint deduplication;
- explicit `diarization_failed` behavior and valid silent output;
- duration, upload-size, disk-space, and retention limits;
- exact `verbose_json 1.0` result compatibility.

## Floating Recording Card Regression Matrix

Automated coverage includes:

- card readiness before main-window hiding, non-hiding failure states,
  keeping a reopened main window visible, and preserving the card through
  pause, capture interruption and finalization until safe completion;
- work-area clamping for taskbar insets, negative monitor coordinates,
  scaling and small displays;
- event subscriptions before initial reads, ignoring stale read/command
  responses, duplicate command suppression and listener cleanup;
- volume-driven waveform bounds, stale-level expiry, silent flattening,
  paused/finalizing freeze, reduced-motion behavior and animation cleanup;
- shared logarithmic meter/waveform response for RMS 0.005, 0.01, 0.02 and
  0.03, quiet microphone-only speech, monotonic strength, overload clamping,
  silent/sub-floor/invalid inputs and unavailable-source meters;
- independent per-source maximum-frame-RMS publication, a short speech frame
  followed by silent frames before publication, and clearing peaks so the
  next silent window returns zero;
- pause/resume/stop command reuse, error visibility, opening the main window,
  keyboard expansion, Escape and directional movement.

Browser acceptance uses mock IPC at 216×56, 216×136 and 216×208 logical
pixels, including 125% zoom, long errors, keyboard controls, microphone-only
activity at RMS 0.01, silence and failed saves. Main-window meters must also
remain readable at minimum and wide window sizes. This verifies presentation, not native
window integration.

Windows acceptance must additionally cover starting successfully from the
main UI, tray and shortcut; startup failure leaving main visible; card
readiness before main hiding; taskbars on different edges, mixed-DPI
monitors, drag/expand placement; no focus steal on appearance; reopening main
without re-hiding; native close recovery; pause/stop through both windows;
and finalization success/failure. Existing silence reminder behavior is
unchanged.

Native regression testing must initiate creation through an actual
synchronous WebView IPC command, then invoke pause/resume/stop and start a
second session. Calling `begin` only from a background test thread misses
the Windows synchronous-command deadlock. Verify command return, card
readiness, main-window hiding, finalization and destruction with bounded
waits.

Run the isolated window test on an interactive Windows desktop after
`npm run build:web`:

```powershell
cargo run --offline --release --manifest-path scripts/native-overlay-regression/Cargo.toml --target-dir src-tauri/target
```

It uses synthetic recording snapshots and a separate WebView profile; it
does not open storage or capture audio. A 45-second watchdog terminates only
the test process if the event loop deadlocks.
The harness is a separate binary because Tauri's Windows build resources
(including the common-controls manifest) are linked to application binaries,
not ordinary Rust unit-test executables.

## Settings Center Regression Matrix

Recording-source visibility coverage includes:

- normalized, case-insensitive filename matching across PID/path changes;
  invalid names and duplicates; SQLite persistence, restore, and legacy
  defaults without a migration;
- independent selection/hide buttons, arrow/typeahead navigation, Escape,
  outside dismissal, focus restoration, and the always-available manager;
- initial saved filters before default selection, hiding all matching
  processes, explicit re-selection after hiding (including shortcut starts),
  and single-name undo;
- failed-save rollback with draft retention, in-flight enumeration races,
  and the shared settings queue across recorder/Settings navigation;
- active recording continuity while changing visibility from Settings.

Browser acceptance also checks long titles and filenames, empty and fully
hidden lists, keyboard-only hide/restore, no horizontal overflow at 1280×800
and 980×640, and usable controls at 125% display scaling. Browser tests using
mock IPC verify presentation only; SQLite durability and capture invariants
require Rust tests and the relevant Windows acceptance scenarios.

Automated coverage for Settings must include:

- category navigation, parent-category highlighting on management routes,
  management-page back navigation, session-only route restoration, and
  first-run routing precedence;
- full-height settings mode retaining the application sidebar while omitting
  the normal global header/footer, including the active-recording notice;
- serialized ordinary-settings autosave, newest-snapshot coalescing, success
  feedback, persistence rollback, directory-picker cancellation, specialized
  default Provider commands, and no leave prompt for confirmed ordinary
  settings;
- paired shortcut draft submission on blur or Enter, whitespace trimming,
  conflict feedback without replacing the effective pair, disabled shortcuts,
  and no shortcut re-registration for unrelated settings writes;
- model-provider API-key keep/replace/clear and masking, model tests against
  the unsaved provider draft, model discovery and manual fallback, explicit
  save/delete with Rust's deletion errors, same-key hints, and first-ready
  model selection for an empty feature setting;
- grouped feature-model selects that list only models of the right type and
  disable models of providers missing a required key;
- DashScope editable API root with associated guidance, fixed speech model,
  no speech model discovery, a text model on the same provider, and temporary
  upload disclosure;
- built-in template read-only behavior and copying, custom-template create,
  save, revision update, archive, load failures, and dirty-editor navigation
  protection;
- the first-run checklist allowing non-blocking category and Provider
  navigation, Provider round trips, and only **Finish** or **Set up later**
  persisting completion for the next startup.

Manual visual acceptance covers `1280×800` and `980×640`, Windows `125%`
scaling, Chinese long text, keyboard navigation and focus, plus disabled,
loading, empty-list, and error states. The category navigation must remain
visible and the workspace must not scroll horizontally.

Rust coverage for model providers includes one DashScope provider resolving a
speech and a text model with one key, model-type limits per provider type,
immutable provider and model types, key keep/replace/clear, probe credentials,
feature-model type checks, blocked deletion by feature settings, active jobs,
and voiceprints, and the legacy migration: id preservation, default mapping,
`ai_document_versions` foreign-key retargeting, the backup file, an id
collision between legacy tables, and rollback that keeps the legacy tables.

Recording-title coverage includes default-name recognition, initial and
migrated title sources, excerpt budgets, ordering, truncation, and plain-text
fallback, reply normalization, no-overwrite manual rename with a case-only
exception, numeric suffixes for generated titles, skipped automatic titles
for `ai` and `user` sources and during transcription, undo, the protected
title model, the menu action's disabled reasons and progress label, the
settings section, and the automatic-title toast with undo and failure text.
The in-flight guard reports one start and one end per request and refuses a
second request for the same recording. The UI follows progress events and
the initial `list_generating_titles` result, shows the list and detail
indicators, disables 重命名 while generating, and clears the title highlight
after its duration.
Manual acceptance covers a real title model, a locked file, and an imported
recording that keeps its name.

## Diagnostic Logging Regression Matrix

Automated coverage for local diagnostics must include:

- UTC RFC3339 timestamps, one-line records, JSON escaping, and bounded text;
- the typed field allowlist rejecting sensitive field names;
- one active log plus two archives after rotation;
- Settings rendering and the open-directory command path without enqueueing an
  unrelated settings save or changing complex-editor dirty state;
- lifecycle metadata for recording, import, ASR, and LLM work, including
  correlation IDs, coarse phases, HTTP status, elapsed time, estimates, and
  actual token usage where available;
- no audio, transcript or document content, titles, user paths, Base URLs,
  credentials, authorization values, request/response bodies, or raw Provider
  errors in emitted diagnostic records.

## AI Document Regression Matrix

Automated coverage for AI documents must include:

- four deterministic built-in templates and immutable built-in behavior;
- custom-template clone, revision increment, and archive behavior;
- LLM provider API-key masking plus keep, replace, clear, and delete behavior;
- configurable Responses API root/full-endpoint request and response parsing,
  official-OpenAI authentication requirements, and compatible Chat Completions
  response parsing, including rejection of incomplete or
  token-truncated output, without placing prompt content in logs;
- several independent documents per recording/template, migration of the
  legacy one-per-template constraint without losing versions, and
  monotonically increasing version numbers, including failed and cancelled
  attempts;
- `regenerate` without parent output, and rejection of new `revise` requests;
- speaker-template rejection when the transcript has no speaker labels;
- local input-budget rejection before network access;
- collision-safe create-new paths, YAML identities, atomic file writes, and no
  overwrite of an existing or concurrently created path;
- `ready`, `modified`, and `missing` file states plus identity-checked relink;
- safe Markdown preview with raw HTML disabled and remote images not loaded;
- syntax-highlighted fenced code in preview and local PDF export of the same
  sanitized rendered body, with the first H1 as the safe default filename and
  PDF metadata title, selected-version/path IPC, and restoration of the app
  title plus print-root cleanup after both success and failure;
- PDF destination validation for empty, relative, non-PDF, directory, and
  missing-parent paths without creating output during validation, plus
  revalidation of the exported file before revealing it in Explorer;
- document-first and version-second UI selection, with newest successful
  version selected by default;
- separate “新建 AI 文档” (`create`, any applicable template, de-duplicated
  default title) and “创建新版本” (`regenerate`, selected document's template)
  entry points, with no AI revision action;
- the compact AI document toolbar keeping new document, new version, Markdown
  copy, and overflow actions visible while generation details remain keyboard
  accessible inside overflow;
- three context lifetimes and per-version prompt/provider/template snapshots;
- credential-free request JSON matching the submitted body, successful raw
  response JSON and normalized usage persistence, nullable-column migration
  for historical databases, and on-demand IPC reads;
- a keyboard-operable Generation details drawer and Request/Response tabs,
  collapsible syntax-highlighted JSON, copy actions, long-value wrapping, and
  explicit unavailable states for historical versions;
- recording deletion preserving Markdown by default and deleting exact linked
  paths only after explicit opt-in, completed-status filtering, and an immediate
  YAML identity check;
- stale asynchronous preview responses never replacing the currently selected
  version, and official OpenAI providers without a key staying out of generation
  UI while unauthenticated third-party Responses providers remain available;
- icon-only actions exposing an accessible custom tooltip on keyboard focus
  without retaining a duplicate native `title` tooltip;
- application restart converting queued or generating rows to `interrupted`.

Provider integration acceptance uses synthetic text only. It must not place a
real meeting transcript or generated business document in committed fixtures or
ordinary technical logs.

## Manual Hardware Acceptance

Before a release that changes audio capture or ASR behavior, exercise relevant
scenarios on Windows 11:

1. Open the application selector with Zoom, Tencent Meeting, Feishu, Chrome or
   Edge, and one ordinary Win32 application running. Confirm software icons,
   the fallback icon, long-title truncation, keyboard selection, app exit and
   PID restart at 100%, 125%, and 150% display scaling. Then record and play
   back a normal meeting with application capture and a microphone.
2. Start a FunASR transcription, interrupt upload, and confirm it resumes from
   the server offset.
3. Exit Nota while the server is processing, relaunch, resume, and confirm the
   existing remote job is used.
4. Cancel during server inference, wait for the current server window to stop,
   then resume.
5. Complete a result locally and confirm remote cleanup failure does not remove
   the local transcript.
6. Test a legacy OpenAI-compatible provider to ensure WAV chunk behavior has
   not regressed.
7. Use a controlled long recording with at least two speakers whose turns cross
   server window boundaries; verify one speaker keeps one label throughout the
   final meeting.
8. For the four-hour limit, confirm working memory remains bounded by the
   server window and verify disk-full errors are explicit.
9. With Paraformer, retranscribe a controlled rapid-turn recording once with a
   known speaker-count target and once with automatic detection. Confirm the
   target reaches whole-meeting clustering, weakly similar speakers are not
   merged merely to reach it, sentence timestamps remain ordered, and automatic
   mode does not change the response schema.
10. With SenseVoice and Fun-ASR-Nano, retranscribe a rapid-turn region that has
    little silence. Confirm a multi-speaker VAD may become finer segments,
    concatenated text is unchanged, speaker timestamps remain ordered, and the
    client needs no protocol or local-database migration.
11. Use a meeting that produces at least 20 local window centroids. Confirm
    whole-meeting clustering is deterministic in automatic and specified-count
    modes, weakly similar people are not merged at a window boundary, a target
    may return additional safe clusters, and multiple raw labels can still be
    resolved to one local participant name.
12. In recording management, right-click a list item and open its containing
    folder. Then scroll a long transcript and confirm the player and
    transcription actions span the full scroll-viewport width, retain internal
    spacing around the player, and cast a shadow only below the pinned region.
    Confirm no transcript content leaks above or beside it and every timestamp
    keeps the `HH:MM:SS` form.
13. Open speaker management on a meeting with at least three raw speakers and
    confirm no server request starts. Play a clean preview and several
    representative utterances; verify hover, playing color, pause icon,
    switching, and range-end cleanup. Reduce the Nota window height and confirm
    the compact action footer and save button remain visible while both speaker
    panes scroll independently. Save one name with voiceprint persistence left
    off, reopen, and confirm the label survives without adding a person or sample
    to Voiceprints. Test two customers with the same name in separate recordings
    and switching transcript versions. Then explicitly run analysis, opt in for
    only one speaker, and verify other named speakers remain local. Editing a
    linked person's label must not rename their global profile. Finally assign the
    last speaker without a configured server and confirm clearing one mapping
    leaves every omitted mapping untouched.
14. With Enterprise WeChat `5.0.9.6065` and Tencent Meeting, keep the meeting
    connected while switching layouts, sharing the screen for more than 30
    seconds, minimizing, restoring, and changing child processes. Confirm none
    of those window/process transitions triggers a reminder. Keep the selected
    application silent: no reminder may appear before three minutes, and
    **Application has had no sound for a while** must appear at approximately
    three minutes without claiming that the meeting ended. **Continue
    recording** must suppress repeats until audible application audio returns;
    pause time and capture-rebuild time must not count toward the three minutes.
    Then force a repeatable process-loopback capture failure: a short failure
    that recovers before 15 seconds must not prompt; a continuous failure must
    show **Application audio capture interrupted** after about 15 seconds.
    Recovery must dismiss that prompt. Both continue actions must retain the
    current scope, microphone, pause state, session, and Ogg file. Finally
    choose **Stop and save** and verify normal finalization. Repeat prompt layout
    checks at 100%, 150%, and 200% display scaling with enlarged system text.
15. Select all system audio and the default microphone while no application
    is playing audio. Speak before starting playback and again after pausing
    and resuming with playback stopped. Verify the microphone meter responds
    without switching devices and the saved file contains both speech intervals
    and the intervening playback in order.
    During one recording, switch between two physical microphones, disable the
    microphone, enable it again, and repeat a switch while paused. Confirm the
    same Ogg file remains active, meeting audio is not interrupted by stale
    microphone packets, the UI reflects the backend-selected device, AEC shows
    convergence after each enabled switch, and a deliberately unavailable
    device leaves the previous microphone selected. Repeat once with a
    Bluetooth headset to cover A2DP/HFP mode changes.
16. Import one file each in MP3, AAC-LC M4A, ALAC M4A, WAV, and FLAC from a
    removable or phone-synchronized directory. Confirm duration, playback,
    seeking, transcription, and AI-document actions use the managed Ogg; the
    original files remain byte-identical. Import an exact duplicate, a corrupt
    file, an HE-AAC/protected M4A, and a batch with one bad middle item. Confirm
    duplicate/unsupported failures are explicit, later items continue, cancel
    preserves completed items, and no `.partial.ogg` remains. Repeat with low
    disk space and by terminating the app at the prepared-file commit boundary,
    then relaunch and verify startup reconciliation.

Real-model and hardware acceptance results should record software versions,
model id, device type, audio duration, and pass/fail observations. They must not
include the recording or transcript in ordinary logs or committed artifacts.

## Recording Detail Layout Acceptance

### Application Icon Acceptance

- Confirm the sidebar microphone artwork matches the installed Start menu and
  window icon. It must not render a replacement Lucide action glyph.
- Check the Windows tray on light/dark taskbars at 100%, 125%, 150% and 200%
  scaling: idle uses the app mark only; preparing/recording/finalizing add a red
  lower-right badge. Pause uses amber; capture reminders/errors use warning
  amber. Check tooltip/menu distinctions and pending-decision priority.
- Finish recording and confirm the unmodified idle icon returns. Tray show,
  pause/resume, stop/save and capture-prompt re-entry must still work.
- Pixel tests verify the badge leaves the rest of the icon unchanged and that
  idle states exactly match the embedded asset. Browser/pixel tests do not
  replace this Windows system-tray check.

### Layout and Dialogs

- Verify the full-height recording workspace at 1280×800, 980×640 and Windows
  125% scaling: persistent app navigation, independent list/body scrolling,
  bottom playback controls, and no horizontal page overflow.
- Check focus mode, keyboard tab switching, overflow actions, drawer Escape and
  focus restoration. Tab/focus changes must not replace audio or reset playback
  and the current record's reading positions. Recording-active warnings and the
  return-to-recorder action remain available.
- Compare create and regenerate dialogs with the pre-layout baseline:
  all fields, settings/request tabs, Provider/model linkage, token estimates,
  budget errors and submit/cancel states must remain unchanged. Assert complete
  generation payloads.
- Regress generation progress/cancel, missing/externally modified Markdown,
  file relinking, stale responses, and on-demand request/response inspection.
  Retain all existing playback, speaker, export and transcription tests.
- Export a synthetic long AI document to PDF on Windows 11 at 100%, 125%, and
  150% scaling. Inspect every page for A4 margins, Chinese/Latin typography,
  heading-page breaks, long lists, links, quotes, tables, inline/fenced code,
  syntax colors, wrapped long lines, and absence of application chrome. Confirm
  the first H1 becomes both the suggested filename and the document title shown
  by Chrome's PDF viewer, while no-H1 documents use the stored title. Confirm
  remote images stay placeholders, cancellation creates no file, overwrite uses
  the native save confirmation, completion reports success with an optional
  “打开文件夹” toast action that selects the PDF in Explorer, and invalid or
  unwritable destinations produce an actionable error without changing the
  Markdown version.
- Verify generation dialogs and the details drawer close on backdrop clicks,
  but not inside clicks, cancelled pointers, secondary buttons, or text-selection
  drags ending outside. Submission blocks close/cancel/backdrop dismissal. Check
  drawer focus restoration and JSON keyboard expansion after the Lucide icon
  adaptation. At both viewport sizes, scroll the complete form and confirm
  header/footer remain visible and scrollbars never cover the shell's corners.
- Visual fixtures must be synthetic and must not call real model services.
  Browser viewport checks do not replace real Windows/WebView2 scaling and
  audio-device acceptance.

## Documentation Verification

Documentation-only changes do not require rebuilding the application unless
they reveal or accompany a code change. Before merging them:

- ensure all relative links resolve;
- verify state names and field names against Rust and TypeScript types;
- verify protocol semantics against the server OpenAPI schema and contract
  tests;
- confirm planned behavior is marked draft;
- check that README, specification, ADR, and changelog serve distinct purposes
  rather than copying the same text.

## Definition of Done

A behavior change is complete when:

- implementation and migrations are present;
- appropriate automated tests pass;
- user-visible changes are in `CHANGELOG.md`;
- README entry-point material is current;
- affected specifications are updated;
- an ADR records any long-lived architectural decision;
- privacy and logging constraints remain intact.

Transcript output changes must additionally verify that clipboard and TXT
serialization remain identical, speaker labels are preserved without invented
identities, plain-text fallback is unchanged, and post-export file navigation
does not expose transcript content in logs.
