# ADR 0020: Manage Speech and Text Models Under Shared Model Providers

- Status: Accepted
- Date: 2026-12-03
- Last updated: 2026-12-03
- Decision owners: Nota maintainers

## Context

Nota stores ASR providers and LLM providers in two tables, `asr_providers`
and `llm_providers`, managed from two settings pages. Each row combines one
endpoint, one API key, and one model. One account that offers both speech
and text models, such as Alibaba Cloud Model Studio, must be configured
twice with the same key. The planned recording-title feature needs another
text model, which would add a third place to configure.

Running transcriptions resolve credentials through the provider id stored in
each generation. AI document versions reference `llm_providers` by foreign
key. Both keep provider name, kind, and model ID as text snapshots.

## Decision

Introduce one "模型供应商" settings tab backed by `model_providers` and
`provider_models`:

- A provider holds a type, name, endpoint, and API key.
- A provider owns any number of models. Each model is typed `speech` or
  `text` and carries its own parameters.
- The provider type decides which model types are allowed and which endpoint
  each type uses. 阿里云百炼 supports both types with one API key.
- Feature settings reference a model: `transcription_model_id`,
  `ai_document_model_id`, and later `recording_title_model_id`. Voiceprint
  analysis keeps referencing a Nota ASR Server provider.
- Deleting a model or provider is blocked while a feature setting or an
  active job depends on it.
- A one-time migration turns each legacy row into one provider and one model,
  keeps legacy ids as provider ids, and does not merge rows.

The specification is [`model-providers.md`](../model-providers.md).

## Alternatives Considered

### Keep two lists and share only the key

Rejected because each feature would still need its own provider list, and
the recording-title feature would add a third. Sharing keys across lists
also needs a link between rows that the user cannot see.

### One endpoint per model instead of per provider

Rejected because the user would re-enter the endpoint for every model. The
provider type already decides how a speech or text endpoint is derived.

### Merge legacy rows that share a key

Rejected because two rows with the same key may intentionally use different
endpoints or workspaces, and a wrong merge is hard to undo. A list hint shows
providers that share a key, and the user tidies them up.

### Clear feature settings when a model is deleted

Rejected because it silently stops automatic transcription and, later,
automatic titles. Blocking the delete with a message names what depends on
the model.

## Consequences

- One API key per account, and every feature selects from the same models.
- History rows and running jobs keep working because provider ids and text
  snapshots are preserved.
- The migration rebuilds `ai_document_versions` to point its foreign key at
  `model_providers`, and drops the legacy tables.
- Downgrading to an older Nota version is unsupported. A file backup taken
  before the migration is the manual way back.
- The AI generation dialog can no longer send an arbitrary model ID; the
  model must exist on its provider first.
- Deriving the Alibaba text endpoint from the speech API host depends on
  workspace-specific hosts serving `/compatible-mode/v1`. The shared host is
  the verified case; workspace hosts are covered by manual acceptance.

## Compatibility and Evolution

A new provider type declares its allowed model types and endpoint rules
alongside its adapter. A new model type, such as embeddings, adds a value to
`model_type` and the features that consume it. A new feature adds one
settings key that references a model of the right type.
