# AI Recording Titles

- Status: Accepted
- Last updated: 2026-12-04
- Owners: Nota desktop maintainers
- Related code: `src-tauri/src/titles.rs`,
  `src-tauri/src/storage/recording_titles.rs`, `src-tauri/src/asr.rs`,
  `src-tauri/src/controller.rs`, `src/App.tsx`,
  `src/components/RecordingsWorkspace.tsx`,
  `src/components/settings/pages/TranscriptionSettingsPage.tsx`
- Related decision:
  [`0021-ai-recording-titles.md`](decisions/0021-ai-recording-titles.md)
- Related specification: [`model-providers.md`](model-providers.md)

## Problem

Captured recordings are named `YYYY-MM-DD_HH-MM_会议录音`. The name carries no
meaning, and the recording list searches titles only, so finding a meeting by
topic gets harder as recordings pile up.

## Goal and Non-Goals

After a recording is transcribed, a user-selected text model proposes a short
title from the transcript, and Nota renames the recording. The user can also
generate a title on demand and undo any generated title.

Non-goals for this change:

- full-text transcript search;
- renaming imported recordings automatically;
- renaming AI document files or folders that already exist;
- editing titles inside the transcript view.

## Title Source

`recordings.title_source TEXT NOT NULL DEFAULT 'user'` records where the
current title came from.

| Value | Set when | Automatic title may replace it |
|---|---|---|
| `default` | A recording is captured or recovered with the generated name | Yes |
| `ai` | A generated title is applied | No |
| `user` | The user renames, or the recording was imported | No |

The manual "AI 生成标题" action may replace any source. Undo restores both the
previous title and the previous source.

The startup migration adds the column. Existing captured rows whose title
still matches `^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}_会议录音(_\d+)?$` become
`default`; every other existing row stays `user`. This is a one-time
heuristic: Nota never recorded whether an old title was typed by the user.

## Settings

The 语音转写 page gains a 录音标题 section:

| Control | Setting key | Default |
|---|---|---|
| 标题模型 (grouped text-model select) | `recording_title_model_id` | empty |
| 转写完成后自动生成标题 (checkbox) | `auto_title` | `false` |

- `recording_title_model_id` is the `recordingTitle` feature model from
  [`model-providers.md`](model-providers.md). Deleting the referenced model is
  blocked like the other feature models.
- The checkbox is disabled while no title model is selected. Clearing the
  model also turns automatic titles off.
- The section states that a transcript excerpt is sent to the selected
  model's provider.

## Generation

```mermaid
flowchart TD
    Done[Transcription generation completed] --> Auto{auto_title on, title model set, and title_source is default?}
    Auto -- no --> Stop[Keep the title]
    Auto -- yes --> Queue[Hand the recording to the title worker]
    Manual[User chooses AI 生成标题] --> Read
    Queue --> Read[Read the current transcript through Storage::transcript]
    Read --> Excerpt[Build an excerpt within the character budget]
    Excerpt --> Model[Request a title from the title model]
    Model --> Clean[Normalize and sanitize the reply]
    Clean --> Check{Recording still eligible?}
    Check -- no --> Stop
    Check -- yes --> Rename[Rename the file and row without overwriting]
    Rename --> Event[Emit recording://title with the previous title and source]
    Event --> Toast[UI shows the new title with undo]
```

### Input

- The transcript is read through `Storage::transcript`, so the current
  generation and the [meeting end point](meeting-end-point.md) apply.
- The excerpt budget is `input_token_budget − 512` characters, clamped to
  500–4,000. The first half of the budget holds sentences from the start of
  the meeting; an opening sentence longer than that half is truncated. The
  rest holds sentences sampled evenly across the remaining transcript, in
  their original order, after a `……` line that marks the gap. A short
  transcript is sent whole. A transcript without sentences uses the start of
  its plain text.
- Speaker labels and names are not included.

### Request

- The request reuses the AI document client for the model's protocol
  (Responses API or Chat Completions), non-streaming, with the model's
  configured maximum output tokens.
- The system instruction asks for one title in the transcript's language, at
  most 20 Chinese characters or 8 English words, without quotes, prefixes, or
  information that is not in the excerpt, and nothing but the title.

### Output

- The reply's first non-empty line is used. Nota strips wrapping quotes and
  brackets (`"` `“”` `「」` `《》`), a leading `标题：` or `Title:`, and trailing
  punctuation, collapses whitespace, and truncates to 40 characters.
- The result then goes through the existing `sanitize_title` rule.
- An empty result fails with "模型没有返回可用的标题".

### Applying the title

- The title remains the recording's file name, as with manual renames.
- Rename never overwrites a file. A name is taken when the file, its
  `.ogg.copying` sibling, or another recording row's path (compared without
  case) already uses it. A generated title then becomes `<title> (2)`,
  `<title> (3)`, and so on up to 999. The file is moved with `MoveFileExW`
  without `MOVEFILE_REPLACE_EXISTING`.
- Immediately before renaming, Rust checks that the recording still exists,
  is not being transcribed, and, for automatic titles, still has
  `title_source = 'default'`. A user rename made while the model was working
  therefore wins.
- The file is moved first and the row updated next. When the file move
  fails, for example because the file is locked, nothing changes. When the
  row update fails, the file is moved back.

### Workers and failures

- One title worker thread processes automatic requests in order, so the ASR
  worker never waits for a model. Manual generation runs as its own blocking
  task. A recording has at most one title request in flight.
- Transcription completion never depends on title generation.
- Rust emits `recording://title-progress` with `{ recordingId, generating }`
  when a request starts and again when it ends, for both automatic and manual
  requests, including requests that end by being skipped. The end event is
  sent from the same guard that releases the in-flight mark, so it is sent on
  success, failure, and skip alike.
- `list_generating_titles()` returns the recordings with a request in flight,
  so a window that loads after a request started shows its state.
- An automatic failure shows a warning toast with the reason, similar to an
  automatic transcription that did not start. A manual failure shows an
  error toast. Neither changes the title.

## Manual Rename Safety

These rules also apply to the existing 重命名 action:

- Renaming to the name of another file in the same directory is rejected
  with "已有同名录音" instead of replacing that file. A rename that only
  changes letter case of the same file is allowed.
- Renaming is rejected while the recording is being transcribed, because
  resumed and segmented jobs reopen the recording by path, and while a title
  is being generated for it.
- A manual rename sets `title_source = 'user'`.

## Interaction

- The recording's more-actions menu gains "AI 生成标题" below 重命名. It is
  disabled, with the reason as a second line referenced by
  `aria-describedby`, when no ready title model is selected, the recording
  has no completed transcript, or it is being transcribed.
- While a request runs, automatic or manual, the menu item shows
  "正在生成标题…" and is disabled, and 重命名 is disabled with the reason
  "正在生成标题，完成后可重命名".

### Waiting state

The waiting state appears where the title is, so the user sees which
recording is being renamed without opening a menu.

- **Detail header.** A 16 px Lucide `LoaderCircle` with the `spinning`
  animation sits after the title, followed by "正在生成标题…" in the muted
  caption style. The title keeps its current text and truncation; the
  indicator never wraps onto a second line.
- **List row.** A 14 px `LoaderCircle` follows the title inside the row's
  title line. It is decorative (`aria-hidden`); the row's accessible name
  gains "，正在生成标题". The title truncates first so the icon stays
  visible.
- **Announcements.** The detail caption is in a `role="status"` region, so
  screen readers hear the start once. The rename toast announces the result.
- **Reduced motion.** The icon does not rotate.
- **No layout shift.** The list row reserves no space when idle; the icon
  appears inside the existing title line, which already truncates.

### Title change highlight

After a generated title or an undo is applied, the title in the list row and
in the detail header gets a brand-tinted background
(`--color-surface-brand`) that fades out over
`--motion-duration-highlight` (1,200 ms). It marks which recording changed
when the user was looking elsewhere, and it disappears without interaction.
With reduced motion the background shows for the same time without a fade.
A manual rename typed by the user does not highlight, because the user just
made that change.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Generating: title-progress generating=true
    Generating --> Highlighted: TitleChange applied
    Generating --> Idle: failed or skipped
    Highlighted --> Idle: highlight duration ends
    Idle --> Highlighted: undo applied
```
- After a title is applied, the existing toast shows "已将录音重命名为「X」"
  with 撤销. Undo restores the previous title and source through the same
  no-overwrite rename.
- Existing AI document files keep their paths. New AI document versions use
  the current recording title, as they do after a manual rename today.

## IPC

| Command or event | Purpose |
|---|---|
| `generate_recording_title(recordingId)` | Manual generation; returns the updated `RecordingItem` and the previous title and source |
| `restore_recording_title(recordingId, title, titleSource)` | Undo |
| `recording://title` event | Automatic result: recording id, previous title and source, new title, or an error message |
| `recording://title-progress` event | A title request started (`generating: true`) or ended (`false`) |
| `list_generating_titles()` | Recording ids with a title request in flight, for the initial load |

`TitleChange` carries the updated `RecordingItem`, `previousTitle`, and
`previousSource`; undo sends the previous values back. `RecordingItem` does
not carry the source, because the UI never needs it. `AppSettings` gains
`autoTitle` and `recordingTitleModelId`. `FeatureModel` gains
`recordingTitle`.

## Privacy and Diagnostics

- Generation contacts a provider only when the user enables automatic titles
  or chooses "AI 生成标题".
- Logs use the `titles` component with `title_applied`, `title_skipped`,
  and `title_failed`, and record the recording id, provider id, model ID,
  mode (`auto` or `manual`), duration, and an error code. They never record the excerpt, the
  model reply, or the old or new title, because titles are derived from
  transcript content.

## Acceptance

Automated tests:

- migration classifies default-named captured rows as `default` and imported
  or renamed rows as `user`;
- excerpts respect the budget, keep sentence order, exclude sentences after
  the meeting end point, and fall back to plain text;
- reply normalization strips quotes, prefixes, and punctuation, and rejects
  an empty reply;
- generated titles get a ` (n)` suffix instead of replacing another file;
  manual rename to a taken name fails; a case-only rename succeeds;
- an automatic title is skipped when the user renamed the recording first,
  when the source is `user` or `ai`, and while the recording is transcribed;
- undo restores the title and source;
- deleting the title model is blocked while selected; clearing it turns
  automatic titles off;
- the menu action's disabled states, progress text, and undo toast;
- the progress events start and end for success, failure, and skip;
- the list and detail indicators appear from progress events, the row's
  accessible name includes the state, 重命名 is disabled while generating,
  and the highlight appears after a title change and an undo but not after
  a typed rename.

Manual acceptance enables automatic titles with a fast text model, records a
short meeting, and confirms the new title in the list and on disk, undo, a
manual regeneration, and that an imported recording keeps its name.
