# ADR 0021: Generate Recording Titles with a User-Selected Text Model

- Status: Accepted
- Date: 2026-12-04
- Last updated: 2026-12-04
- Decision owners: Nota maintainers

## Context

Captured recordings are named after their start time. The list searches
titles only, so a meeting is hard to find by topic. A recording's title is
also its file name on disk.

Nota did not record whether a title was generated or typed by the user, and
renaming replaced an existing file with the same name instead of refusing.

## Decision

- Store `recordings.title_source` (`default`, `ai`, or `user`).
- When automatic titles are enabled, a completed transcription asks the
  `recordingTitle` feature model for a title, but only for recordings whose
  source is still `default`. A manual action may regenerate any title.
- Keep the title and the file name identical. Renaming never overwrites a
  file: generated titles get a numeric suffix, and manual renames to a taken
  name fail. Renaming is refused while the recording is being transcribed.
- Read the transcript through `Storage::transcript`, send a bounded excerpt
  without speaker labels, and log no title or transcript text.
- Automatic titles are off by default because they add a provider request.
- Show the waiting state next to the title it will replace, for automatic
  and manual requests alike, instead of only in a menu or a notification.

The specification is [`recording-titles.md`](../recording-titles.md).

## Alternatives Considered

### Display title separate from the file name

Rejected for now. It would keep files stable, but the user also browses
recordings in Explorer, and two names for one recording add a concept to
every rename, export, and AI document path.

### Rename imported recordings too

Rejected because an imported file name is usually chosen by the user or the
phone app and may carry meaning Nota cannot see.

### Reuse the AI document model

Rejected because title generation should be fast, and the user may prefer a
smaller model for it than for documents.

### Generate titles inside the frontend

Rejected because provider credentials and HTTP requests stay in Rust, and an
automatic title must work while the main window is hidden in the tray.

## Consequences

- Generated titles make the list searchable by topic without new search
  features.
- Renaming files on disk can fail when another program locks the file; the
  title then stays unchanged.
- The migration can classify an old title as `default` only by its pattern.
- Transcript excerpts reach one more provider when the user enables titles.

## Compatibility and Evolution

The new column defaults to `user`, so unknown rows are never renamed
automatically. Full-text search, a separate display title, or titles for
imported recordings can be added later without changing `title_source`.
