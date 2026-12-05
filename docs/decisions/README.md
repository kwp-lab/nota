# Architecture Decision Records

- Status: Accepted
- Last updated: 2026-12-04
- Owners: Nota maintainers

ADRs record consequential technical choices that future maintainers should not
have to reconstruct from a code diff. They explain context, the chosen option,
rejected alternatives, and consequences.

## Index

| ADR | Status | Decision |
|---|---|---|
| [0001](0001-whole-meeting-funasr-jobs.md) | Accepted | Use durable whole-meeting jobs for FunASR |
| [0002](0002-keep-recording-core-policy-neutral.md) | Accepted | Keep participant-notification policy out of the core application |
| [0003](0003-local-speaker-identification.md) | Accepted | Keep voiceprints and participant identity in the local Rust backend |
| [0004](0004-clean-voiceprint-sample-selection.md) | Accepted | Enroll voiceprints only from server-filtered clean speaker ranges |
| [0005](0005-markdown-first-ai-meeting-documents.md) | Accepted | Keep generated Markdown authoritative and append a file for every successful AI version |
| [0006](0006-fluent-inspired-nota-design-tokens.md) | Accepted | Use Fluent-inspired semantic tokens while keeping Nota's own visual identity |
| [0007](0007-normalize-imported-audio-to-managed-ogg.md) | Accepted | Normalize imported audio to a Nota-owned Ogg copy with built-in Rust codecs |
| [0008](0008-local-privacy-safe-diagnostic-logs.md) | Accepted | Keep bounded diagnostic event logs local, text-based, and privacy-safe |
| [0009](0009-generated-release-license-compliance.md) | Accepted | Generate release legal artifacts and reciprocal-license source archives from locked dependencies |
| [0010](0010-direct-dashscope-file-transcription.md) | Partially superseded | Connect directly to DashScope from the Nota client |
| [0011](0011-versioned-transcription-generations.md) | Accepted | Preserve completed transcription generations and select one current version |
| [0012](0012-local-cross-provider-hotword-library.md) | Accepted | Keep reusable hotword lists local and snapshot one list per transcription generation |
| [0013](0013-configurable-trusted-dashscope-api-roots.md) | Accepted | Allow configurable trusted DashScope shared and workspace API roots |
| [0014](0014-meeting-local-speaker-names.md) | Accepted | Default to recording/version-local names and explicitly enroll reusable people per speaker |
| [0015](0015-transcribe-saved-meetings-during-recording.md) | Accepted | Transcribe saved meetings independently of an active recording |
| [0016](0016-floating-recording-status.md) | Accepted | Keep persistent recording status in a separate local waveform window |
| [0017](0017-independent-ai-documents-per-template.md) | Accepted | Allow several independent AI documents per template and remove in-app AI revision |
| [0018](0018-segment-long-dashscope-recordings.md) | Accepted | Split DashScope recordings longer than two hours into sequential segments with independent speaker labels |
| [0019](0019-recording-meeting-end-point.md) | Accepted | Apply a recording-level meeting end point when reading transcripts |
| [0020](0020-unified-model-providers.md) | Accepted | Manage speech and text models under shared model providers |
| [0021](0021-ai-recording-titles.md) | Accepted | Generate recording titles with a user-selected text model and never overwrite files on rename |

## Lifecycle

- Use the next four-digit number and a short kebab-case filename.
- Start with `Proposed` when a decision is still under review.
- Change it to `Accepted` only when implementation is authorized.
- Do not rewrite the reasoning of an accepted ADR to make history look
  cleaner.
- When a decision changes, add a new ADR and mark the old one `Superseded by
  ADR NNNN`.
- Small implementation details that do not constrain future architecture
  belong in specifications or code comments, not ADRs.

## Template

```markdown
# ADR NNNN: Decision Title

- Status: Proposed
- Date: YYYY-MM-DD
- Last updated: YYYY-MM-DD
- Decision owners: Team or maintainers

## Context

What problem, constraints, and forces require a decision?

## Decision

What will the project do? State the durable rule explicitly.

## Alternatives Considered

Which credible alternatives were rejected, and why?

## Consequences

What becomes easier, harder, required, or intentionally unsupported?

## Compatibility and Evolution

How can this decision change without silently breaking existing behavior?
```
