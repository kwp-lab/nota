# AI Meeting Documents

- Status: Accepted
- Last updated: 2026-11-27
- Owners: Nota desktop maintainers
- Related code: `src-tauri/src/ai.rs`, `src-tauri/src/storage.rs`,
  `src-tauri/src/pdf_export.rs`, `src/components/AiDocumentsPanel.tsx`,
  `src/components/AiDocumentReader.tsx`, `src/components/AiSettingsSection.tsx`
- Related decision:
  [`0005-markdown-first-ai-meeting-documents.md`](decisions/0005-markdown-first-ai-meeting-documents.md),
  [`0011-versioned-transcription-generations.md`](decisions/0011-versioned-transcription-generations.md),
  [`0017-independent-ai-documents-per-template.md`](decisions/0017-independent-ai-documents-per-template.md)

## Scope

AI documents are an optional, explicit post-transcription workflow. A user can
apply a built-in or custom task template to one completed meeting transcript
and produce a shareable Markdown file. Recording and transcription remain
independent of this feature and continue to work without an LLM provider.

The first release includes four built-in templates:

- concise meeting summary;
- meeting action items;
- summary grouped by speaker;
- stand-up and action items grouped by speaker.

Speaker templates require diarized transcript segments. Recording/version-local
names and explicitly linked participant names are resolved at generation time
without rewriting raw `speaker_N` labels. Updating a name does not rewrite an
existing Markdown document or its historical speaker-name snapshot.

## Document and Version Model

An AI document is one independent output of a recording, created from one
template. A recording may hold any number of documents, including several from
the same template; each has its own title, document requirements, and version
selector. The template only describes how a document is generated. It does not
identify the document.

Every generation attempt appends a version ledger row. Every successful
attempt creates a new `.md` file with a monotonically increasing version number;
Nota must never overwrite a previous generated file. The UI opens the newest
completed version by default and lets the user select any earlier version.
The toolbar has two generation entry points, one per outcome:

- **New AI document** (`create`): pick any non-archived template, including
  one the meeting already used. The title defaults to the template name,
  suffixed with `(2)`, `(3)`, ... when that title is already taken in this
  meeting. Document requirements start empty. Available when a provider is
  ready and at least one template applies to the transcript.
- **Create new version** (`regenerate`): appends a version to the selected
  document. The template is fixed to the document's template (archived
  templates remain usable here); the title, meeting context, and document
  requirements start from current values and may be edited before generating.
  Available when a document is selected, a provider is ready, and the
  document's template applies to the transcript.

A new version is generated from scratch from the current transcript and
context; it never includes the text of an earlier version. Nota does not offer
an in-app AI revision of an existing version. Users who want to keep manual
edits edit the Markdown file directly.

```mermaid
flowchart TD
    Toolbar[AI document toolbar] --> NewDoc[New AI document]
    Toolbar --> NewVersion[Create new version]
    NewDoc --> C[create: choose template, title, requirements]
    NewVersion --> G[regenerate: selected document's template]
    C --> Row[New ai_documents row, version v001]
    G --> Next[Next version number of the selected document]
```

Generation modes have distinct semantics:

| Mode | Model input | Parent version |
|---|---|---|
| `create` | Current transcript and context | None |
| `regenerate` | Current transcript and context; no previous AI output | None |
| `revise` | Historical only; new requests are rejected | Recorded parent, if any |

Versions created by the removed AI revision action keep `mode = revise` and
their `parent_version_id`, and remain readable. If a Markdown file was edited
outside Nota, preview uses the current on-disk content. A hash mismatch is
displayed as `modified`; it is not treated as corruption and the file is never
rewritten.

## PDF Export

A completed, readable AI document version can be exported to a user-selected
`.pdf` path. PDF is a derivative for sharing: the versioned Markdown file stays
authoritative, no new document/version row is created, and export never changes
the selected version.

React renders the Markdown once with GFM and syntax highlighting. At export it
clones that already-sanitized rendered body into a temporary print-only root,
so the PDF cannot inherit clipped application scroll containers. The print
stylesheet uses A4 portrait pages, Nota's existing typography and semantic
colors, bounded reading width, wrapped code, repeating-safe table geometry, and
visible backgrounds. Remote Markdown images remain text placeholders and are
not fetched for either preview or export.

The first non-empty rendered H1 is the export title. Nota uses its visible text
for the native save dialog's suggested filename after Windows filename
sanitization, and temporarily assigns the same text to the WebView document
title so WebView2 writes meaningful PDF title metadata. If no H1 exists, the
stored AI document title is used. The application document title is restored
after both successful and failed exports.

Rust validates that the requested version is still readable and that the
destination is an absolute PDF path in an existing directory, then asks the
current local WebView2 instance to print the temporary document. Native browser
headers and footers are disabled. Export adds no network capability and must
not log document content, titles, or destination paths.

After a successful export, Nota shows a transient success toast with an
`Open folder` action. The action revalidates that the selected path is an
existing PDF before asking Windows Explorer to reveal the file. Nota does not
open Explorer automatically, so repeated exports do not interrupt the user's
document workflow.

```mermaid
sequenceDiagram
    participant User
    participant UI as React Markdown reader
    participant Rust as Rust PDF command
    participant WV as Local WebView2
    participant FS as User-selected PDF

    User->>UI: choose Export PDF and destination
    UI->>UI: derive title from first H1 and clone rendered body
    UI->>UI: temporarily apply H1 as WebView title
    UI->>Rust: export version ID and destination path
    Rust->>Rust: validate version and destination
    Rust->>WV: PrintToPdf with A4 settings
    WV->>FS: write PDF locally
    WV-->>Rust: completion status
    Rust-->>UI: success or actionable failure
    UI->>UI: restore app title and remove temporary print root
    UI-->>User: show success toast with Open folder action
    User->>Rust: optionally reveal exported PDF
    Rust->>FS: validate existing PDF
    Rust-->>User: select file in Windows Explorer
```

## Context Layers

The generation dialog separates context by lifetime:

| Context | Lifetime | Typical content |
|---|---|---|
| Meeting background | Shared by AI documents for this meeting | Project background, acronyms, roles, meeting goal |
| Document requirements | Shared by all versions of this document | Audience, tone, language, length, focus |
| This-run request | Only this version | A one-off emphasis for this generation |

The fixed Nota safety policy remains owned by the application. Custom templates
may edit task instructions and output structure, but cannot replace that policy.
Transcript text, background, and an existing Markdown body are delimited as
untrusted source data so instructions embedded in them do not become system
instructions.

## Provider Boundary

Rust owns provider credentials and all LLM HTTP requests. React receives
provider metadata and `hasApiKey`, never the stored key. A generation uses a
text model from [model providers](model-providers.md): the dialog offers one
grouped select of ready text models, defaults to the AI document model, and
checks the selected model's input-token budget. Free-text model IDs are not
accepted at generation time. Technical logs must not
contain credentials, prompt bodies, transcript content, or model output.

- Responses API providers use the user-configured API root (OpenAI's
  `https://api.openai.com/v1` is only the default), append `/responses` when
  needed, put the fixed policy in `instructions`, put the assembled task in
  `input`, and send `store: false`. OpenAI's official endpoint requires an API
  key; third-party endpoints may omit it when their own authentication policy
  allows that.
- OpenAI-compatible providers use non-streaming Chat Completions with separate
  system and user messages.
- The generation dialog can request a read-only preview assembled by the same
  Rust request-body builders used for submission. Responses previews expose
  `instructions` and `input`; Chat Completions previews expose the system and
  user `messages`. Preview payloads never include API keys or authorization
  headers.
- Generation is never automatic. A provider is contacted only after the user
  explicitly submits the generation dialog.
- React uses the `tokenx` dependency to estimate only the model-visible input
  fields in that preview. Responses and Chat Completions use separate field
  adapters over the shared estimator. The same estimate appears on the
  generation-settings and request-preview tabs, is recorded with the version,
  and is checked against the configured input-token budget before submission.
  The estimate remains guidance rather than provider billing truth; successful
  responses retain provider-reported usage when available.
- The read-only JSON preview preserves indentation while wrapping long values
  within the container; users should not need horizontal scrolling to inspect
  `input` or `instructions`.
- A non-empty but incomplete provider response, including a Responses
  `incomplete` status or Chat Completions `finish_reason: length`, fails the
  version instead of publishing a truncated document.
- Every newly reserved version stores the exact request body that Rust will
  send. A successfully completed version also stores the original Provider
  response JSON and normalized input/output usage. Request snapshots never
  include API keys or authorization headers. Response snapshots preserve the
  Provider-controlled JSON verbatim but Nota never adds runtime credentials to
  it. Both snapshots are loaded by React only when the user opens **Generation
  details**.
- The document preview keeps the body visible and opens **Generation details**
  in a right-hand drawer. Generation details shows normalized usage plus separate request and
  response JSON trees. Historical versions created before snapshot persistence
  explicitly report that their original JSON is unavailable.

The initial implementation intentionally does not include transcript chunking,
ACP, autonomous tools, cross-meeting retrieval, or task-system synchronization.
A transcript that exceeds the configured budget is rejected before network
access with guidance to select a larger-context model or reduce supplied
context.

## Lifecycle

The AI manager uses one background worker and prevents concurrent jobs for the
same document. Cancellation is cooperative: a queued job stops before network
access, while an in-flight blocking HTTP request is marked cancelled after the
request returns. The cancellation flag is checked again after the temporary
file is synchronized and immediately before the final no-replace file commit.

```mermaid
stateDiagram-v2
    [*] --> Queued: "reserve document and append version row"
    Queued --> Generating: "worker starts"
    Generating --> Completed: "new Markdown is atomically committed without replacement and hash committed"
    Queued --> Cancelled: "user cancels"
    Generating --> Cancelled: "cancel observed before file commit"
    Queued --> Failed: "queue or preparation failure"
    Generating --> Failed: "provider, validation, or file failure"
    Queued --> Interrupted: "application exits"
    Generating --> Interrupted: "application exits"
    Completed --> Modified: "on-disk hash differs"
    Completed --> Missing: "indexed path no longer exists"
    Missing --> Completed: "matching YAML identity is relinked"
```

The persisted diagnostic exchange follows the same payload used for network
submission; it is not reconstructed later from mutable settings or the current
transcript:

```mermaid
sequenceDiagram
    participant UI as React generation dialog
    participant Rust as Rust AI manager
    participant DB as Local SQLite ledger
    participant LLM as Configured LLM Provider
    participant FS as Versioned Markdown file

    UI->>Rust: submit generation request and token estimate
    Rust->>Rust: assemble request body once
    Rust->>DB: append version and request JSON snapshot
    Rust->>LLM: POST the same request body with runtime authorization
    LLM-->>Rust: raw response JSON
    Rust->>Rust: validate and normalize Markdown plus usage
    Rust->>FS: atomically create new Markdown version
    Rust->>DB: complete version with response JSON and usage
    UI->>Rust: read generation details on demand
    Rust-->>UI: saved JSON; request excludes runtime authorization
```

Successful file commit ordering is:

1. reserve the version ledger row with the exact request JSON;
2. validate the provider response and normalize a Markdown body and usage;
3. assemble Nota YAML identity metadata and the body in memory;
4. write a new same-directory temporary file and call `sync_all`;
5. atomically move it to a previously unused `.md` path with replacement
   disabled, so a concurrently created user file is never overwritten;
6. atomically commit the response JSON, usage, content hash, and `completed`
   status to SQLite;
7. emit the typed status event.

The generated YAML front matter contains opaque Nota document, version, and
recording identities plus generation metadata. It does not contain prompts,
credentials, transcript text, or the provider response outside the document
body.

## File Ownership and Relinking

The default root is `Documents\Nota\AI Documents`. Each meeting receives a
folder based on its title plus a short recording identifier. The directory is
created only when the first successful generation writes a file.
The configured global root is resolved again for every new generation, so
changing it in Settings affects subsequent versions even when that meeting had
generated versions under an older root. Historical versions retain their exact
file paths, and the Explorer action resolves and selects that exact file.

Markdown is the authoritative document content. SQLite is an index and
generation ledger containing associations, status, snapshots, hashes, and
paths, but not a second copy of the generated body. Moving or renaming a file
makes the indexed version `missing`; Nota may scan the configured meeting
folder or let the user choose a file, then relink only when its YAML document
and version identities match.

Deleting a recording preserves associated Markdown files by default. The
confirmation dialog offers an unchecked option to delete exact completed files
that Nota can still associate. Immediately before deletion, Rust requires the
on-disk YAML document and version identities to match the ledger. A moved,
replaced, failed-attempt, or otherwise unverified path is preserved.

## Template Evolution

Built-in templates are seeded with stable identifiers and are not directly
editable or archivable. Users may clone one and edit the clone. A clone inherits
whether diarized speaker labels are required, and custom templates expose that
requirement explicitly. Updating a custom template increments its revision.
Each version snapshots the exact task
instructions, output requirements, provider name/model, speaker-name mapping,
transcription generation, and all three context layers used for that run.

When a recording has multiple completed transcription generations, the
recording-detail version selector determines the current source. Starting an
AI generation reads that exact transcript and stores its generation number in
the AI version ledger. Switching the recording to another transcription later
does not relabel or rewrite an existing AI document version.

Regeneration uses the current template revision. Historical versions retain
their snapshots so future UI and diagnostics can explain how they were made
without depending on the current template text.
