# Recording, Transcription, and AI Document Data Lifecycle

- Status: Accepted
- Last updated: 2026-11-28
- Owners: Nota desktop maintainers
- Related code: `src-tauri/src/paths.rs`, `src-tauri/src/storage.rs`,
  `src-tauri/src/asr.rs`, `src-tauri/src/ai.rs`, `src-tauri/src/importer.rs`,
  `src-tauri/src/audio/recovery.rs`
- Related tests: Rust `storage::tests`, `asr::tests`, and `paths::tests`

## Data Classes

| Data | Location | Lifetime |
|---|---|---|
| Captured final Ogg recording | User-selected recording directory | Until the user deletes or moves it |
| Imported source audio | User-selected external path | Never owned or modified by Nota |
| Imported normalized Ogg copy | User-selected recording directory | Until the user deletes or moves the Nota copy |
| Audio import partial Ogg | User-selected recording directory, hidden `.nota-import-*.partial.ogg` | One import attempt; removed on failure/cancel or reconciled at startup |
| Audio import commit journal | Local SQLite `audio_import_jobs` | Until the managed Ogg and recording row are atomically reconciled |
| Recovery Ogg | Nota recovery directory | Until recovery, discard, or successful finalization |
| Settings and recording index | Local SQLite | Application lifetime |
| ASR provider API key | Local SQLite, Rust access only | Until replaced, cleared, or provider deletion |
| Local transcript generations and segments | Local SQLite | Until recording deletion |
| Reusable hotword lists | Local SQLite | Until the user deletes the list |
| Generation hotword snapshot | Local SQLite, backend-only full text | Until the associated recording is permanently deleted |
| Participant names and confirmed meeting assignments | Local SQLite, Rust access only | Until participant, assignment, or recording deletion |
| Recording/version-local display names | Local SQLite `recording_speaker_names` | Until explicit clear or recording deletion |
| CAM++ voiceprint embeddings | Local SQLite BLOB, Rust access only | Until sample or participant deletion |
| Voiceprint candidate WAVs | Recovery `VoiceprintTemp` directory | One clean-sample analysis request; stale files are removed at startup |
| Legacy temporary WAV | Recovery `TranscriptionTemp` directory | One provider request; stale files are removed at startup |
| Remote FunASR upload and checkpoints | Nota ASR Server data directory | Until client DELETE or server retention expiry |
| DashScope temporary Ogg object | Alibaba Cloud model-bound temporary storage | About 48 hours; Nota cannot delete it early |
| DashScope task result | Alibaba Cloud signed result URL | Provider-controlled, currently about 24 hours; Nota downloads promptly |
| DashScope checkpoint | Local SQLite `provider_state_json` and `remote_job_id` | Until local transcript commit or a new confirmed generation |
| LLM provider API key | Local SQLite, Rust access only | Until replaced, cleared, or provider deletion |
| AI templates, context, document/version ledger, and prompt snapshots | Local SQLite | Until recording or template deletion rules apply |
| AI request and successful Provider response JSON snapshots | Local SQLite, loaded on demand | Until the owning recording is deleted |
| Generated AI document body | Versioned Markdown file in the user-selected AI document directory | Until the user moves or deletes it |
| AI generation temporary file | Same directory as its target Markdown | One atomic write attempt; removed on failure |
| Technical diagnostic logs | Local application Logs directory | One 10 MiB active file plus two rotating archives |

The original Ogg is the durable media source. Transcription must never mutate or
replace it.

## Local SQLite Model

SQLite uses WAL mode, foreign keys, and secure deletion.

### Recording source visibility preferences

The existing `settings` key/value table stores `hidden_capture_executables`
as a JSON array of normalized executable filenames. No schema migration is
required. Databases and IPC settings without this field default to an empty
list. Writes trim surrounding whitespace, lowercase, deduplicate and sort
names; a nonempty filename ending in `.exe` is required. Paths, wildcards,
control characters and invalid Windows filename characters are rejected
before any preference in that settings write is changed.

These preferences remain until explicitly restored by the user, survive
process/application restarts, and apply to all paths and process IDs sharing
a filename. They filter candidate discovery only. They never delete media,
change an active capture source, or exclude an application's audio from
system-wide recording. The frontend receives typed settings; SQLite access
remains in Rust.

### `recordings`

Owns the durable recording identity, title, path, creation time, duration,
indexed byte size, and recovery marker. `origin` distinguishes `captured` and
`imported` media. Imported rows also retain the original file name, detected
format, exact-source SHA-256, and import time. The hash remains Rust/SQLite
metadata and is not exposed to React. `current_transcription_generation`
points to the completed transcript version selected for display, export,
speaker management, and new AI document generation. The nullable
`meeting_end_ms` marks where the meeting ended; transcript reads exclude
sentences that start at or after it without rewriting stored transcripts, as
specified in [`meeting-end-point.md`](meeting-end-point.md).

`title_source` records whether the title is the capture default (`default`),
an AI title (`ai`), or the user's (`user`); only `default` titles are renamed
automatically. The column is added at startup with default `user`, and
existing captured rows whose title still matches the capture name become
`default`. Renaming moves the file without replacing another file and is
refused while the recording is being transcribed, as specified in
[`recording-titles.md`](recording-titles.md).

An imported row points to Nota's normalized Ogg copy, never to the external
source path. Deleting or recycling an imported recording affects only that
managed copy and its local dependent data. The file originally selected by the
user remains untouched.

Deleting a recording cascades its local transcription state and legacy chunk
rows. Moving a file outside Nota can leave an indexed path that is reported as
missing rather than silently substituted.

Recording deletion also cascades AI index and version rows. Associated
Markdown files are preserved by default and remain ordinary standalone user
documents. If the user explicitly checks **also delete linked AI Markdown**,
Rust considers only completed version paths and deletes a file only when its
Nota YAML document and version identities still match the ledger. It must not
delete failed-attempt reservations, replaced files, or search for moved files.

### `model_providers` and `provider_models`

`model_providers` stores the provider type, name, endpoint normalized for its
type, and API key. `provider_models` stores each model's type (`speech` or
`text`), model ID, and, for text models, the input-token budget and maximum
output tokens; deleting a provider cascades its models. Provider lists exposed
to React return `has_api_key` and the names of providers sharing the same key;
they never return the stored key.

The settings keys `transcription_model_id` and `ai_document_model_id`
reference models. `voiceprint_provider_id` references a Nota ASR Server
provider. Deleting a referenced model or provider, or one used by a queued or
running job, is rejected. See [`model-providers.md`](model-providers.md).

### `ai_templates`

Stores stable built-in templates and user-owned templates. Built-ins have a
unique `builtin_key` and cannot be edited or archived. Editing a custom
template increments `revision`; historical generation rows retain snapshots of
the previous task and output requirements.

### `ai_meeting_profiles`, `ai_documents`, and `ai_document_versions`

`ai_meeting_profiles` stores the meeting folder and reusable meeting context.
`ai_documents` owns one independent document within one recording and
records the template it was created from. Several rows may share the same
`(recording_id, template_id)`; `ai_documents_recording_created` indexes
documents by recording. Databases created before this rule carried a
`UNIQUE(recording_id, template_id)` constraint. At startup Nota rebuilds that
table without the constraint inside one transaction, with foreign keys
temporarily disabled so dropping the old table cannot cascade into
`ai_document_versions`; it runs `foreign_key_check` before committing and
rolls back on any failure. Document and version identities are preserved.

`ai_document_versions` is append-only generation history. It stores mode,
optional parent version, status, path and hash, provider/template/transcript
snapshots, three context layers, the exact credential-free request JSON,
successful raw response JSON, token estimates and usage, and bounded failure
detail. Request and response snapshots are nullable so databases and versions
created before this feature remain valid. It intentionally does not store the
generated Markdown body.

A successful generation first creates and synchronizes a new file, atomically
moves it without replacement, then marks the row `completed` with its hash. A
failed, incomplete-provider, or cancelled attempt retains its ledger row and
does not reuse its version number. At
startup, `queued` and `generating` rows become `interrupted`.

At read time a missing path is reported as `missing`; a content-hash mismatch
is reported as `modified`. External edits are valid document content and do not
rewrite the stored completion hash. Relinking changes only the indexed path and
requires matching Nota YAML document and version identities.

### `transcriptions`

Rows use `(recording_id, generation)` as their primary key. A recording may
therefore retain multiple attempts and completed transcript versions. Important
fields are:

| Field | Meaning |
|---|---|
| `generation` | Monotonic local attempt number |
| `provider_id` | Provider used to resolve current credentials |
| `provider_name`, `provider_kind`, `model_id` | Snapshot used for stable display, execution, and capabilities |
| `speaker_count` | Nullable per-generation Provider-specific clustering reference (`1–64` FunASR, `2–100` DashScope) |
| `status` | Local lifecycle status |
| `protocol` | `nota_batch_v1`, `legacy_chunks`, or `dashscope_filetrans_v1` |
| `remote_job_id` | Current FunASR job id or DashScope `task_id`, if acknowledged |
| `provider_state_json` | Versioned Provider-private recovery checkpoint; never returned to React |
| `idempotency_key` | Stable UUID for creation retries within this generation |
| `progress_phase/current/total/unit` | Provider-independent progress |
| `completed_chunks/total_chunks` | Legacy chunk compatibility progress |
| `text`, `segments_json`, `language` | Durable result for this generation |
| `error_message` | Bounded user-facing failure detail |

Starting or resuming a local transcription stores `status=queued` and
`progress_phase=preparing`; it does not claim an upload or remote server queue.
Actual Provider execution updates those phases. Resume preserves remote job
identity, Provider-private checkpoint, and completed chunks, even while a
different recording is active. This uses existing fields and needs no schema
migration.

### `participants`, `voiceprints`, and speaker name mappings

`participants` owns the stable local display name. `voiceprints` stores
little-endian f32 vectors with their model fingerprint, dimension, source
recording reference, raw speaker, and preview timestamps. React never receives
the vector BLOB.

`recording_speaker_assignments` maps a raw speaker label to a participant for
one recording and transcription generation. `segments_json` remains raw.
The desktop transcript IPC returns both a display-only `speakerNames` map and a
stable `speakerAssignments` map containing nullable participant ids. A local
label has `participantId: null`, not a synthetic global identity.
`recording_speaker_names` stores independent display names using the same
recording/generation/raw-speaker key, with no participant foreign key. Names
persist across restarts but are not offered for cross-meeting matching. A
transaction enforces exclusive local-name versus global-link mappings; the
resolver reads both kinds into the same name map. Management saves
are patches: omitted raw speakers remain unchanged and only an explicit clear
deletes one mapping. This prevents a partial confirmation pass from erasing an
earlier pass. Default typed names touch only the local-name table; selecting
an existing person updates its meeting link without creating a person.
Only successful, per-speaker, explicitly selected voiceprint enrollment may
create/reuse a global profile and upsert its embedding. Batch failure rolls
back all name, link, profile, and sample mutations.
Renaming a participant updates historical display at read time. Deleting one
sample preserves assignments; deleting a participant cascades samples and
assignments so affected transcripts fall back to `speaker_N`. Recording
deletion removes assignments and nulls voiceprint source references, leaving
the embedding usable but its preview unavailable.

Beginning a new transcription increments `generation`, snapshots the selected
provider and optional FunASR speaker count, creates a new idempotency key,
and creates a new row without changing any older row. The previously selected
completed transcript remains current while replacement work is in progress.
Completion atomically commits the new result and advances
`recordings.current_transcription_generation`. Selecting an older completed
generation moves only that pointer; it never rewrites transcript content or
Provider metadata. Explicitly starting a replacement retires resumable state
from the previous unfinished attempt: temporary Provider checkpoint fields and
legacy chunk checkpoints are cleared after best-effort remote cleanup, while
the bounded failure row remains as attempt history.

```mermaid
flowchart LR
    A["Generation 1<br/>FunASR completed"] --> P["recordings.current_transcription_generation"]
    B["Generation 2<br/>DashScope running"] --> C{"Local result committed?"}
    C -->|"no"| P
    C -->|"yes"| D["Generation 2<br/>DashScope completed"]
    D --> P
    U["User selects an older completed version"] --> P
    P --> R["Read, copy, export, speakers, and AI use one generation"]
```

### `transcription_chunks`

This table belongs to `legacy_chunks` and `dashscope_filetrans_segmented_v1`.
Each row stores one completed local WAV chunk or DashScope segment result so an
interrupted transcription can skip work already committed for the current
generation. Segment rows keep provider-relative timestamps and labels; the
merge applies offsets and renumbering only to the committed transcript.
Starting a new generation deletes the recording's earlier rows.

FunASR server windows must not be copied into this table; they remain private
server checkpoints until the meeting-wide result is finalized.

Single-file DashScope (`dashscope_filetrans_v1`) never uses
`transcription_chunks`. Its checkpoint stores only stage, the temporary
`oss://` object and expiry, and submit-attempt time. The segmented protocol
wraps that checkpoint in version 2 together with the segment plan and active
segment index, and records progress in the nullable `segment_index` and
`segment_count` columns. A successful local commit clears the checkpoint, the
task id, and `segment_index`. A `submitting` checkpoint
without task id is deliberately ambiguous and cannot be automatically retried.

### `audio_import_jobs`

This private journal bridges the filesystem and SQLite commit. It temporarily
stores the source path, original display metadata, final and partial paths,
hash, duration, size, and commit phase. React receives only an in-memory typed
batch snapshot; it never receives this journal or the source hash.

The commit order is:

1. insert a `writing` journal row;
2. decode to a uniquely named partial Ogg and synchronize it;
3. persist detected metadata and mark the job `prepared`;
4. atomically rename the partial file to its final path;
5. mark the file committed;
6. transactionally insert the imported `recordings` row and delete the journal.

At startup, a fully prepared partial is renamed and committed, an already
renamed final file is indexed, and any earlier incomplete partial and journal
are removed. This prevents orphaned visible recordings and database rows that
point to incomplete media.

## FunASR Lifecycle

```mermaid
stateDiagram-v2
    [*] --> LocalQueued: New generation
    LocalQueued --> Uploading: Remote job created
    Uploading --> ServerQueued: Full Ogg committed
    ServerQueued --> Processing
    Processing --> Diarizing
    Diarizing --> Finalizing
    Finalizing --> LocalCompleted: Result committed locally
    LocalCompleted --> RemoteDeleted: DELETE acknowledged

    Uploading --> Cancelled: User cancel
    ServerQueued --> Cancelled: User cancel
    Processing --> Cancelled: User cancel
    Cancelled --> Uploading: Resume incomplete upload
    Cancelled --> ServerQueued: Resume server processing

    Uploading --> Interrupted: App shutdown
    ServerQueued --> Interrupted: App shutdown
    Processing --> Interrupted: App shutdown
    Interrupted --> Uploading: Resume or recreate
    Interrupted --> Processing: Resume existing job
```

Local and remote state are intentionally decoupled. For example, a remote job
may become `succeeded` while Nota is closed; local state remains `interrupted`
until the user resumes and the result is committed.

## Commit Ordering

The success path must preserve this order:

1. fetch and validate the remote `verbose_json 1.0` result;
2. write text, segments, language, completion time, and status to local SQLite;
3. emit the local completed summary;
4. request remote deletion;
5. clear `remote_job_id` only after deletion is acknowledged.

Reversing steps 2 and 4 risks permanent transcript loss if Nota exits after the
server deletes the only completed result.

## Failure and Restart Matrix

| Failure point | Durable state | Resume behavior |
|---|---|---|
| Before remote creation response | Local idempotency key | Repeat create safely |
| During Ogg PATCH | Remote committed offset | Query task and resume from server offset |
| After upload, before complete response | Remote job and full offset | Repeat complete safely |
| While queued or processing | Remote task and server window checkpoints | Resume polling or remote processing |
| After remote success, before local result commit | Remote result | Fetch again |
| After local commit, before DELETE | Local transcript and remote id | Local completion stands; cleanup retries best-effort |
| Application exit during any local active status | Local row becomes `interrupted` | User resumes the same generation |
| Remote task expired | Local generation and original Ogg | Create a new remote task and upload from zero |

## Migration Rules

Missing transcription execution columns are added at database open:

- `protocol`;
- `remote_job_id`;
- `idempotency_key`;
- `progress_phase`;
- `progress_current`;
- `progress_total`;
- `progress_unit`;
- `speaker_count`.

Existing rows default to `legacy_chunks` so previously completed or resumable
work preserves its original semantics; their speaker count remains null. A migration must not reinterpret old
independent chunks as a meeting-wide speaker scope.

The transcription-history migration rebuilds the former
`recording_id`-primary-key table with `(recording_id, generation)` as the
composite key, adds `recordings.current_transcription_generation`, and points
each existing recording at its newest completed generation or, when none is
complete, its newest attempt. No transcript body is duplicated or sent over
the network during migration.

Audio-import migration is additive. Existing `recordings` rows receive
`origin = 'captured'` and nullable source metadata. New databases create the
import journal and an imported-source-hash uniqueness constraint. No existing
recording is reclassified or re-encoded.

Local speaker naming adds `recording_speaker_names` with `CREATE TABLE IF NOT
EXISTS`, a recording-delete cascade and generation-scoped primary key. It does
not rebuild or reclassify legacy person/link/sample rows. Historical zero-sample
people remain intact. Both manual and analyzed save requests validate their
generation before changing data. No audio or transcript segments are rewritten.

The model-provider migration runs once when `asr_providers` or
`llm_providers` exists. It first writes
`<database>.before-model-providers.bak` with `VACUUM INTO`, then in one
transaction turns each legacy row into a provider with the same id plus one
model, maps the two default-provider settings to model settings, rebuilds
`ai_document_versions` so its provider foreign key references
`model_providers`, and drops the legacy tables. Any failure rolls back and
keeps the legacy tables. History snapshots are not rewritten.

Rust and TypeScript serialization names are part of the Tauri IPC contract.
Changing a field requires updating both sides and adding migration or default
behavior for persisted rows.

Hotword migration adds nullable `hotword_entries.weight` with a database check
allowing only `1–5` and `50`; existing rows remain null and therefore use the
selected Provider's default behavior. New transcription generations store a
version-2 structured hotword snapshot. Readers continue to accept legacy JSON
string arrays and interpret them as null-weight entries, so interrupted and
historical generations remain recoverable.

### Removed recording-notice feature

Nota does not own a participant-notification or consent-acknowledgement
workflow. New databases do not create acknowledgement tables or settings, and
the application does not read, write, migrate, or export the legacy
`consents`, `consent_template`, or `recording_notice_acknowledged` data. Those
objects may remain inert in databases created by older builds.

Downstream distributions that require a policy-specific workflow must
implement and document their own storage and retention model.

## Deletion and Retention

Local recording deletion removes associated local transcript rows through
SQLite foreign-key cascades. Permanent recording deletion and recycle-bin
deletion continue to follow the recording-management rules outside the ASR
protocol.

Reading a FunASR result does not delete server data. Deletion occurs only after
the local result commit. If client cleanup never succeeds, the server applies
its configured retention period, currently 24 hours by default.

## Privacy Rules

- Never log API keys, authorization headers, audio, transcript text, or
  transcript segments.
- Never log meeting, document, or window titles; user file paths; Base URLs;
  request or response bodies; Provider error bodies; or generated content.
- Diagnostic logs contain only allowlisted identifiers, state, counts,
  durations, usage, HTTP status, executable basenames, and static error codes.
  They remain local and are never uploaded automatically.
- Do not include meeting data in crash reports, diagnostics, documentation
  examples, or test snapshots.
- Keep filesystem, SQLite, clipboard, export, and ASR HTTP operations in Rust.
- Treat the local database as private application data, not as an encrypted
  credential vault.

The legacy SQLite `events` table remains unused. Any future diagnostic export
or upload feature must define additional redaction, retention, and explicit
user-confirmation behavior before implementation.
