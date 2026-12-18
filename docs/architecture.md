# Nota Client Architecture

- Status: Accepted
- Last updated: 2026-11-27
- Owners: Nota desktop maintainers
- Related code: `src/`, `src-tauri/src/controller.rs`,
  `src-tauri/src/audio/`, `src-tauri/src/storage.rs`, `src-tauri/src/asr.rs`,
  `src-tauri/src/importer.rs`, `src-tauri/src/voiceprints.rs`,
  `src-tauri/src/ai.rs`, `src-tauri/src/pdf_export.rs`
- Related decisions:
  [`0001-whole-meeting-funasr-jobs.md`](decisions/0001-whole-meeting-funasr-jobs.md),
  [`0010-direct-dashscope-file-transcription.md`](decisions/0010-direct-dashscope-file-transcription.md),
  [`0005-markdown-first-ai-meeting-documents.md`](decisions/0005-markdown-first-ai-meeting-documents.md),
  [`0008-local-privacy-safe-diagnostic-logs.md`](decisions/0008-local-privacy-safe-diagnostic-logs.md),
  [`0015-transcribe-saved-meetings-during-recording.md`](decisions/0015-transcribe-saved-meetings-during-recording.md)

## Purpose

Nota is a Windows 11 x64 desktop recorder. Reliable local recording is the
primary product capability; transcription is an optional, explicitly
configured post-recording workflow.

The architecture keeps audio, files, SQLite, credentials, and ASR networking in
the Rust backend. React renders typed state and sends commands through Tauri
IPC. It does not receive PCM audio or read stored API keys.

## Runtime Overview

```mermaid
flowchart LR
    A["Windows applications or output device"] --> B["Rust WASAPI capture"]
    C["Microphone"] --> B
    B --> D["Alignment, AEC, mix, limiter"]
    D --> E["48 kHz mono Ogg Opus"]
    E --> F["Recording file"]
    F --> G["SQLite recording index"]

    S["Phone or external audio: MP3, M4A, WAV, FLAC"] --> T["Rust import manager"]
    T --> U["Built-in decode, mono downmix, 48 kHz resample"]
    U --> E

    H["React UI"] -->|"typed Tauri commands"| I["Rust controller"]
    I --> B
    I --> T
    I --> J["Storage"]
    I --> K["ASR manager"]
    H --> W["Local hotword library"]
    W --> J
    J -->|"generation hotword snapshot"| K
    K -->|"FunASR: original Ogg job"| L["Nota ASR Server"]
    K -->|"OpenAI-compatible: temporary WAV chunks"| M["Configured provider"]
    K -->|"DashScope: temporary upload + async whole-file task"| V["Alibaba Cloud DashScope"]
    J -->|"typed summaries and transcript"| H
    K -->|"asr://status"| H
    F --> N["Voiceprint manager"]
    N -->|"bounded anonymous samples"| L
    N --> O["Local participants and embeddings"]
    O --> J
    J --> P["AI document manager"]
    P -->|"explicit generation only"| Q["Configured LLM provider"]
    P --> R["New versioned Markdown file"]
```

## Component Ownership

| Component | Owns | Must not own |
|---|---|---|
| React and TypeScript | Rendering, user intent, typed IPC calls, transient form input | PCM, direct recording files, SQLite, stored credentials, ASR HTTP |
| Tauri controller | Command boundary, application lifecycle, tray and shortcut integration | Provider-specific transcript normalization |
| Audio pipeline | Capture scope, clock alignment, AEC, mixing, Opus encoding, recovery | Network access or transcript state |
| Audio import manager | Local file validation, exact-file deduplication, decode/resample, managed Ogg creation, cancellation, and crash cleanup | Source-file mutation, network access, ASR, or UI rendering |
| Storage | Settings, recording index, provider snapshots, transcription state and results | Audio capture or HTTP retry policy |
| ASR manager | Queueing, cancellation, provider protocol selection, durable checkpoints, and final commit | UI rendering or raw credential disclosure |
| ASR provider adapter | Provider HTTP, upload validation, task/result parsing, and normalization into Nota transcript types | Queue ownership, React state, or SQLite credentials outside the active request |
| Voiceprint manager | Timestamp candidate planning, bounded Ogg sampling, clean-range response mapping, local matching, and confirmation sessions | Participant-name disclosure to the ASR Server or raw-vector disclosure to React |
| AI document manager | Prompt assembly, LLM requests, cancellation, version lifecycle, atomic Markdown creation, and relinking | Automatic generation, transcript mutation, or in-place overwrite of generated files |
| PDF exporter | Destination/version validation and local WebView2 print completion | Markdown parsing, persistent document state, network access, or content logging |
| Configured ASR service | Model inference and server-side processing | Local recording ownership |
| Configured LLM provider | Explicitly requested text generation | Local Markdown, SQLite, or recording ownership |

### Recording Source Visibility

`App` owns one settings controller for both the recorder and Settings.
Preference mutations share its serialized write queue across navigation;
pending filename additions/removals are applied to the latest confirmed
settings instead of restoring an old whole-list snapshot.

Rust stores `hiddenCaptureExecutables` in local SQLite and filters capture
candidates by case-insensitive executable basename before attaching icons.
The frontend also filters responses against the current list, and retries an
enumeration if that list changed while the request was in flight. Startup
loads settings before reconciling the initial selection.

Hiding the selected executable clears the next-recording selection and
suppresses the usual first-candidate default until the user explicitly
selects a source. Undo/restore makes matching candidates available again
without selecting one. An active recorder retains its original capture
source and uses its authoritative snapshot label. Visibility preferences do
not participate in capture setup, ongoing recovery, source rebinding, or
system-wide audio mixing.

```mermaid
flowchart TD
    A[Hide in picker or add / restore in Settings] --> B[Shared settings mutation queue]
    B --> C[Update visible candidates and clear any hidden selection]
    B --> D[Rust validates and atomically saves local settings]
    D -->|Success| E[Refresh candidates using saved filename filters]
    D -->|Failure| F[Roll back preferences and show the error]
    F --> E
    E --> G[Apply response only against current visibility preferences]
    G --> H[Explicitly choose the next recording source]
    D -->|Hide succeeds| I[Toast offers removal of that one hidden name]
    I -->|Undo| B
```

### Recording Audio Levels

At startup and after a mixer reset, a healthy loopback client may deliver
no packets until playback begins. Each source can start as soon as its
jitter buffer is ready. If both timestamps arrive before either source
starts, the mixer aligns them with leading silence. Once one source starts,
the other joins after buffering without adding the elapsed time again.

~~~mermaid
flowchart TD
    A[Mixing begins or resumes] --> B{Both initial timestamps available?}
    B -->|Yes| C[Align once to the earlier timestamp]
    B -->|No| D{Either stream ready?}
    D -->|No| B
    D -->|Yes| E[Mix available audio with silence for missing frames]
    C --> E
~~~

The mixer computes per-source RMS on each 10 ms frame before AEC and mixing.
For `recording://levels`, the recording worker accumulates each source's
highest frame RMS since the last approximately 100 ms publication, then
clears the accumulator. Pause, microphone source-epoch changes and full
source interruption also clear it. Short speech between publications remains
visible without retaining a previous window's peak during silence.

`src/audio-level.ts` maps these scalar amplitudes to the shared visual range:
`20 * log10(rms)`, clamped from -60 dB (empty) to 0 dB (full). Silence,
sub-floor noise, non-finite and negative values display as zero. Both
`LevelMeter` and `AudioActivityWaveform` use this mapping. It is a relative
activity display, not calibrated sound-pressure measurement. The mapping
does not change recorded samples, AEC, limiting, ASR or silence detection.

```mermaid
flowchart LR
    A[System and microphone frames] --> B[Per-source frame RMS]
    B --> C[Maximum frame RMS per publication window]
    C --> D[Scalar level event / clear window]
    D --> E[Shared logarithmic display mapping]
    E --> F[Main-window meters]
    E --> G[Smoothed floating waveform]
    A --> H[Existing audio processing and recording]
```

### Floating Recording Status

The Rust `RecordingOverlay` owns the secondary window and follows the
authoritative recording session. It is armed only after successful capture
startup and runtime installation. The frontend subscribes to snapshots and
levels before fetching the current snapshot, and acknowledges readiness with
the session ID. Only then may Rust show the card and hide the main window;
failed startup, stale readiness, and secondary-window failures must not hide
the main window. A main window explicitly reopened during recording is not
hidden again by state updates.

Window creation runs on a blocking background task, with a separate render
gate serializing lifecycle updates. It must not run inside a synchronous IPC
handler or a `run_on_main_thread` callback: Windows WebView2 creation can
deadlock in that context, preventing later recording and exit commands from
being dispatched. Tauri marshals native window operations to its event loop.
No recording/session mutex is held while those operations wait.

The card is an undecorated, always-on-top window outside the taskbar. Its
initial position uses the main window's monitor work area, including taskbar
exclusion and display scaling. Resizing preserves its bottom-right anchor
and clamps to the current work area. Position is temporary per recording.
Native dragging and keyboard nudging do not change capture scope.

`RecordingOverlayWindow` receives only existing typed recording snapshots
and scalar system/microphone levels, never PCM. Its continuous decorative
waveform is volume driven, not an oscilloscope trace: healthy system and
enabled healthy microphone levels contribute, stale events decay to silence,
and pause/finalization freeze the waveform. Reduced motion keeps a stable
wave shape and updates activity less frequently. Pause, resume, and stop use
the existing commands and finalization path; opening the main window only
reveals it.

Finalization retains the card and disables capture actions until the backend
confirms completion. Successful completion without a fault destroys the
card. Capture/save faults retain a visible status and a main-window action.
Closing the auxiliary window through the OS reveals the main window instead
of silently removing the recording reminder. Existing silence/interruption
prompts remain independent.

```mermaid
stateDiagram-v2
    [*] --> MainVisible
    MainVisible --> MainVisible: Recording startup fails
    MainVisible --> CardLoading: Capture starts and runtime is installed
    CardLoading --> MainVisible: Card cannot load or show
    CardLoading --> RecordingCard: Ready / show card, hide main
    RecordingCard --> PausedCard: Pause
    PausedCard --> RecordingCard: Resume
    RecordingCard --> SavingCard: Stop / normal finalization
    PausedCard --> SavingCard: Stop / normal finalization
    SavingCard --> [*]: Completed without fault / destroy card
    SavingCard --> AttentionCard: Save failure or retained fault
    RecordingCard --> AttentionCard: Capture or storage fault
    AttentionCard --> MainVisible: Open main window to inspect
```

### Recording Detail Presentation

`RecordingsWorkspace` owns selected-record presentation, native audio playback,
transcription actions, focus mode, and the existing speaker/transcription
dialogs. `AiDocumentsPanel` remains the sole owner of AI workspace reads,
generation drafts, request estimates, version events, file/export actions, and
all three generation-dialog modes. Its toolbar, Markdown reader, and generation
details drawer are presentation components, not additional IPC owners. For PDF
export, the reader owns sanitized HTML and print composition; the Rust command
owns version/path validation and the native WebView2 completion boundary.

The AI panel mounts on first visit and remains mounted while its tab is hidden.
The audio element, record list, and transcript scroller also retain their DOM
identity across tab/focus changes. Markdown reading positions are keyed by
version in transient component state; they are not stored in SQLite or settings.
Leaving the workspace clears this presentation state. Recording changes retain
the existing AI reset behavior and asynchronous identity guards.

```mermaid
flowchart LR
    A[App: workspace shell] --> B[RecordingsWorkspace: audio and detail tabs]
    B --> C[AiDocumentsPanel: selected document and version]
    C --> D[Toolbar: user intent callbacks]
    C --> E[Reader: Markdown and transient scroll positions]
    D --> F[Open generation details drawer]
    F --> G[Read persisted details for selected version]
    G --> H[Apply only if request and version are current]
    D --> I[New document or new version dialog]
    I --> J[Existing preview, validation and explicit generation IPC]
    E --> K[Temporary print-only DOM clone]
    K --> L[Rust validates version and PDF destination]
    L --> M[Local WebView2 writes PDF]
```

Opening tabs, reading documents, inspecting persisted details, and exporting a
PDF do not invoke LLM generation. PDF export adds one local backend command but
no schema, credential, or network path.

### Settings Ownership and Persistence

`App.tsx` owns the canonical settings and Provider summaries shared with the
rest of the application, the current settings route for this application
session, and the one global leave guard for complex editors. The settings
workspace owns category navigation and page composition. Individual pages
receive one aggregated model/actions interface rather than a collection of IPC
callbacks.

`useSettingsController` is the single frontend owner of settings IPC, directory
selection, Provider/template refresh, ordinary-preference autosave, local
feedback, and complex-editor dirty state. The model-provider manager and the
AI template manager use the controller but own their drafts and validation. They save explicitly and must confirm before discarding a changed
draft. Ordinary preference pages never contribute to the global leave guard.

Ordinary settings use optimistic rendering and a serialized, latest-snapshot
queue. The controller sends only one settings write at a time, coalesces newer
intent behind the in-flight write, and rolls back to the last confirmed
snapshot if persistence fails. Default ASR/LLM changes remain specialized IPC
commands so backend validation and automatic-transcription rules stay
authoritative. Shortcut text is a local paired draft and is submitted on blur
or Enter. The Rust controller re-registers global shortcuts only when either
shortcut field changed and restores the previous registration if persistence
fails.

```mermaid
stateDiagram-v2
    [*] --> Confirmed
    Confirmed --> Queued: user changes an ordinary preference
    Queued --> Saving: no settings write is in flight
    Saving --> Queued: newer target snapshot replaces queued target
    Saving --> Confirmed: backend accepts the latest saved snapshot
    Saving --> RolledBack: backend rejects registration or persistence
    RolledBack --> Confirmed: restore the last confirmed snapshot
    Confirmed --> DraftEditor: open Provider or template editor
    DraftEditor --> Confirmed: explicit save or discard confirmed
    DraftEditor --> DraftEditor: navigation blocked until user decides
```

The first-run checklist is a route inside this same workspace. Only its
**Finish** and **Set up later** actions may set `firstRunComplete`; unrelated
autosaves must preserve that field. After first run, the last settings route is
remembered only for the current process and defaults to recording settings on
the next launch.

## Non-Negotiable Invariants

- Recording must work without network access.
- Network access occurs only for an explicit transcription or when automatic
  transcription is enabled.
- A selected application capture failure must be reported; Nota must not
  silently widen capture to all system audio.
- Only one recording may be active.
- Recording capture and audio import must not run at the same time.
- Imported source files are read-only inputs; Nota owns only the normalized Ogg copy.
- Recording controls and recovery actions must remain idempotent.
- The original Ogg recording is never replaced by transcription intermediates.
- A transcript is complete only after its final result is durable in local
  SQLite.
- Cloud Provider capabilities and voiceprint support are snapshotted per
  transcription generation; changing the default Provider cannot rewrite
  historical feature availability.
- Completed transcription generations are append-only until recording
  deletion. One recording-level pointer selects which generation supplies
  display, copy, export, speaker management, and new AI documents.
- API keys, authorization headers, audio, and transcript content must not enter
  technical logs.
- Rust and TypeScript IPC models must change together.
- Raw transcript speaker labels remain immutable; confirmed real names are
  resolved from generation-scoped local assignments.
- AI generation must be explicit and must not modify the transcript or a
  previously generated Markdown version.
- Generated Markdown is authoritative content; SQLite stores its association
  and version ledger rather than a duplicate body.

## Concurrency and Lifecycle

The recording controller owns the single active recording. The ASR manager uses
one background worker thread and a queue, so desktop-side transcription jobs are
processed sequentially. A per-recording cancellation registry prevents the
same recording from being enqueued twice.

Transcription of a saved recording runs independently of an active recording.
The ASR manager does not receive the recording controller or a recording-state
callback. All three Provider protocols, resumed jobs, and legacy chunk decoding
and requests may proceed while a different meeting is recording. Requests read
the indexed, committed recording file; they do not receive the active capture
buffer or recovery file. Recording finalization commits the Ogg before adding
its index entry.

Local ASR enqueue and resume persist `status=queued` with
`progress_phase=preparing`. Provider dispatch supplies subsequent upload and
remote progress. A local wait is distinct from a server queue, which uses
`progress_phase=queued`. On application startup, locally queued, preparing, or
transcribing records are marked `interrupted`; the user can explicitly resume
them.

```mermaid
flowchart LR
    A["Record current meeting"] --> B["Finalize and commit its Ogg"]
    B --> C["Index saved recording"]
    C --> D["Explicit transcription request or enabled auto-transcription"]
    D --> E["Local ASR queue: queued / preparing"]
    E --> F["Single ASR worker dispatches saved file"]
    F --> G["Provider upload, server queue, and processing"]
    G --> H["Commit transcript for that recording and generation"]
    A -. "runs independently of the ASR worker" .-> F
```

The audio import manager owns one sequential, cancellable batch. Recording
start rejects while import is active, and import start rejects while recording
is active. ASR and AI work remain independent because import performs only
local bounded-buffer media conversion. A failed item does not stop later items
in the batch. Application shutdown cancels and joins the importer before exit;
startup either completes an already durable file commit or removes an
uncommitted partial file. Source decoding itself is restarted rather than
resumed after a crash.

For ASR, user cancellation and application shutdown differ:

- User cancellation requests remote cancellation for FunASR and leaves the
  local job resumable.
- DashScope cancellation is remote only while `PENDING`. During `RUNNING`,
  Nota stops local polling, retains the task id, and reports that cloud work
  may continue; resume queries that same task.
- Application shutdown interrupts local work without intentionally cancelling
  the remote FunASR job. A later resume can recover server progress.

The AI document manager has a separate single background worker. It serializes
LLM jobs, rejects concurrent work for the same document, and marks locally
queued or generating versions `interrupted` on application startup. AI versions
are not resumed implicitly because a retry must append a new Markdown version.
Cancellation is checked before request dispatch and again before the new file
is committed.

## Selected-application Capture Reminders

Nota does not attempt to infer whether a third-party meeting has ended. Window
visibility, process lifetime, titles, layout changes, and screen sharing are
not reliable meeting-liveness signals. A reminder describes an observable
audio condition and must not claim that the meeting ended.

The audio layer reports two conditions that Nota can verify:

- **Capture interruption:** selected-application WASAPI process-loopback
  capture cannot be rebuilt continuously for 15 seconds. A single
  capture-session failure begins the grace period; a successful restart clears
  it.
- **Prolonged silence:** while an application capture is healthy and recording
  is not paused, neither the selected application nor an enabled, healthy
  microphone has a sample peak above `0.001` (approximately `-60 dBFS`) for
  three continuous minutes. The recording worker checks admitted source
  packets before alignment, AEC, and mixing, after rejecting obsolete
  microphone epochs. The timer restarts after pause, application-capture
  reconstruction, microphone switching, or audible audio from either source.
  Disabled or disconnected microphones do not contribute activity. This is a
  reminder only; silence is not evidence that the meeting ended.

When either threshold expires, the controller stores a session-scoped pending
decision, shows a Tauri always-on-top prompt, and changes the tray state. Nota
must not stop recording without an explicit user decision. Capture recovery
automatically dismisses an interruption prompt; audible audio from either
active source automatically dismisses a silence prompt, including microphone
audio during application-capture reconstruction. Microphone activity does not
dismiss a capture-interruption prompt. Choosing **Continue** clears only the
current UI decision. The same uninterrupted condition does not generate another prompt:
capture must recover before another interruption reminder, and audible audio
must return before another silence reminder.

```mermaid
flowchart TD
    A["Application recording"] --> E{"Recording paused?"}
    E -- "Yes" --> F["Clear silence timer and discard paused packets"]
    F --> A
    E -- "No" --> P["Recording worker admits application and current microphone packets"]
    P --> Q{"Either active source has a peak above 0.001 before AEC?"}
    Q -- "Yes" --> H["Clear and re-arm silence reminder; dismiss an existing silence prompt"]
    H --> B{"Application capture healthy?"}
    Q -- "No" --> B
    B -- "No" --> C["Retry capture and clear silence timer"]
    C -->|"recovers"| A
    C -->|"fails for 15 seconds"| D["Show capture interruption reminder"]
    B -- "Yes" --> G{"Both active sources continuously silent?"}
    G -- "Less than 3 minutes" --> A
    G -- "3 minutes" --> I["Show prolonged-silence reminder"]
    D --> J{"User decision"}
    I --> J
    J -- "Continue" --> A
    J -- "Stop and save" --> K["Finalize recording"]
```

The continue action only clears the pending decision. It must not change the
selected scope, microphone state, mixer state, or recording state. It does not
trigger capture reconstruction because the audio layer already owns automatic
retries. Prompt actions carry the recording session ID; stale actions from an
older recording are ignored.

The prompt is intentionally a Tauri window rather than a Windows notification
API dependency. This keeps NSIS and portable builds behaviorally identical and
allows both decisions to reach the existing Rust controller. The tray remains
the durable re-entry point if the prompt is dismissed or obscured. The prompt
measures its rendered content and requests a bounded `170–320` logical-pixel
height from Rust; Rust then resizes and re-anchors it at the monitor's lower
right corner. Content beyond the upper bound remains scrollable, so DPI,
accessibility text scaling, long target titles, and error details cannot hide
the decision buttons.

## Application Identity and Tray Rendering

The frontend sidebar imports the packaged app-icon PNG as a build asset, and
Rust embeds the 32 px variant with `tauri::include_image!`. Neither path needs
runtime filesystem access, IPC image payloads, or an extra image dependency.
The tray compositor always starts from the original app mark, adding only a
lower-right anti-aliased badge when the state needs one. Returning to idle
restores the original pixels; badges never accumulate across transitions.
Recording preparation/finalization, pause and capture-warning distinctions
remain visible. Existing state deduplication, main-thread tray updates, menus,
tooltips and recording control ownership are unchanged.

```mermaid
flowchart LR
    S["Recording state + pending capture decision"] --> B["Choose no badge / recording / paused / warning"]
    I["Packaged 32 px application icon"] --> C["Compose corner badge from original pixels"]
    B --> C
    C --> T["Update tray icon on main thread"]
```

## AEC Filter Resets

Echo cancellation uses Sonora 0.2 or later within the locked compatible
dependency series. A render-buffer overrun or echo-path change may reset a
converged filter from 13 partitions to its 12-partition initial size. Shrinking
must preserve the retained partitions without attempting to clear an invalid
reversed range; only newly added partitions are cleared when the filter grows.
Recording continues through these resets with AEC enabled.

## Live Microphone Switching

An active recording may replace or disable only its microphone source. The
meeting-audio selection remains immutable for the session: a microphone change
must not switch the selected application, widen capture to system audio, or
start a second recording file. `RecordingSnapshot.microphoneSelection` is the
authoritative current selection exposed to React; changing it is session-scoped
and does not rewrite the saved default recording preference.

Replacement uses a make-before-break handoff. Each microphone capture instance
stamps packets with a monotonically changing source epoch. Rust starts and
validates the requested device before publishing its epoch. The mixer accepts
only the committed epoch, so packets arriving late from the previous capture
cannot be mixed into the new device. A failed replacement leaves the previous
epoch and capture handle unchanged.

```mermaid
flowchart TD
    A["User selects another microphone"] --> B["Start replacement WASAPI capture"]
    B -->|"start fails"| C["Keep previous microphone and report the error"]
    B -->|"ready"| D["Inherit the recording pause state"]
    D --> E["Commit the new source epoch and snapshot selection"]
    E --> F["Mixer rejects packets from older epochs"]
    F --> G["Reset only microphone buffering and AEC"]
    G --> H["Pad the new microphone to the queued meeting-audio duration"]
    H --> I["Stop the previous microphone capture"]
    I --> J["Continue writing the same Ogg recording"]
```

Resetting the microphone must not discard already queued meeting audio. The new
microphone begins with bounded silence matching the current meeting-audio
buffer, after which both streams resume their normal clock-drift correction.
AEC returns to `converging` and becomes `enabled` only after two seconds of
actual post-switch processing. Disabling the microphone clears its pending
audio and disables AEC. Switching while paused validates the replacement with
a complete WASAPI `Start`/`Stop`/`Reset` cycle before committing it in the
paused state. On resume, the mixer and microphone-only DSP state are reset
before any resumed packets are dequeued, then both captures resume together.

Opening a Bluetooth microphone may change the Windows A2DP/HFP device mode. In
system-audio recording mode, Rust therefore rebuilds the existing system
loopback after the microphone handoff while preserving the same selected
endpoint policy. It must never fall back to another capture scope silently.

## Trust Boundaries

The local SQLite database and recording directory contain private meeting data.
Configured ASR providers are external trust boundaries even when they run on
localhost or the LAN.

Configured LLM providers are a separate external trust boundary. Only an
explicit generation action sends the current transcript and supplied context;
it never sends the body of an earlier generated version. Provider connection tests never send
meeting content. OpenAI requests set `store: false`, but the interface must not
describe that flag as a zero-retention guarantee.

Provider responses are normalized into Nota-owned types for ordinary product
state. The explicit AI **Generation details** read path may additionally return
the locally persisted raw request and response JSON for one selected version.
That path is on demand and never adds runtime authorization or API keys to the
saved request. The raw response remains Provider-controlled data. Neither
payload may be written to technical logs. Technical logs may include
opaque recording identifiers and state names, but never credentials, audio,
transcript text, request bodies, or model output.

LLM responses are also normalized in Rust. Technical logs must not contain the
assembled prompt or generated body. React previews Markdown without raw HTML
and does not automatically load remote images.

## Change Impact

Changes to provider selection, transcription state, progress, IPC fields, or
result persistence are cross-layer changes. They normally require coordinated
updates to:

- `src-tauri/src/models.rs`;
- `src-tauri/src/storage.rs`;
- `src-tauri/src/asr.rs`;
- `src/types.ts`;
- the affected React component and tests;
- [`asr-integration.md`](asr-integration.md) or
  [`data-lifecycle.md`](data-lifecycle.md).
