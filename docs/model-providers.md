# Model Providers

- Status: Accepted
- Last updated: 2026-12-03
- Owners: Nota desktop maintainers
- Related code: `src-tauri/src/storage/model_providers.rs`,
  `src-tauri/src/models.rs`, `src-tauri/src/controller.rs`,
  `src-tauri/src/ai.rs`, `src-tauri/src/voiceprints.rs`,
  `src/modelProviders.ts`, `src/components/ModelOptions.tsx`,
  `src/components/settings/providers/ModelProviderManager.tsx`
- Related decision:
  [`0020-unified-model-providers.md`](decisions/0020-unified-model-providers.md)

## Problem

Settings currently manage two separate provider lists. "语音转写" owns
`asr_providers`, and "AI 文档" owns `llm_providers`. Each row combines one
endpoint, one API key, and exactly one model. Using two models from the same
account, for example a speech model and a text model from Alibaba Cloud Model
Studio, means entering the same API key twice on two pages. The upcoming
recording-title feature would need a third copy.

## Goal and Non-Goals

Nota gets one settings tab, "模型供应商" ("Model Providers" in a future English
language pack). A provider holds a connection and its API key. Each provider
owns any number of models, and each model is typed as speech or text. Feature
pages only choose a model.

Non-goals for this change:

- changing any ASR or LLM wire protocol, retry, or recovery behavior;
- automatically merging existing providers that share an API key;
- adding speech support to the native OpenAI provider type;
- the recording-title feature itself, which only consumes this model;
- a multi-language UI. Only the English term is fixed here.

## Concepts

| Term | UI label | Meaning |
|---|---|---|
| Provider | 供应商 | Type, name, endpoint, and API key |
| Model | 模型 | A model ID on one provider, typed `speech` or `text`, with that model's own parameters |
| Feature model | 默认转写模型, 默认文档模型 | A setting that references one model |

The UI uses "模型供应商" and "供应商" consistently. It replaces the current
mixed labels "转写服务", "模型服务", "AI 模型服务", and "LLM Provider".

## Provider Types

The provider type decides which model types are allowed and which endpoint
each model type uses. The type is fixed when the provider is created.

| Type (`kind`) | UI name | Model types | Endpoint the user enters | Speech protocol | Text protocol |
|---|---|---|---|---|---|
| `dash_scope` | 阿里云百炼 | speech, text | Trusted API host (ADR 0013); defaults to the shared China host | DashScope file transcription under `/api/v1` | Chat Completions under `/compatible-mode/v1` |
| `open_ai` | OpenAI | text | API root, defaulting to `https://api.openai.com/v1` | — | Responses API |
| `open_ai_compatible` | OpenAI 兼容 | speech, text | One API root (HTTP or HTTPS) | Legacy chunks to `/audio/transcriptions` | Chat Completions |
| `fun_asr` | Nota ASR Server | speech | Server base URL | Whole-meeting batch jobs | — |

Rules:

- A `dash_scope` provider stores one normalized API root. An empty value
  defaults to the shared China host. The speech adapter keeps ADR 0013's host
  validation and `/api/v1` path. The text endpoint is derived from the same
  host as `/compatible-mode/v1`. The shared host is the verified case; that
  workspace-specific `*.maas.aliyuncs.com` hosts serve `/compatible-mode/v1`
  is covered by manual acceptance with a real key.
- `dash_scope` speech models are limited to the IDs the DashScope adapter
  supports, as today. Text model IDs are free text.
- `fun_asr` providers also serve voiceprint analysis. That capability belongs
  to the provider, not to a model.
- Speech capabilities (whole meeting, diarization, speaker-count limits,
  hotword mode, cloud upload, duration limit) keep coming from the provider
  type, as `AsrProviderKind::capabilities` does today.

## Data Model

```text
model_providers
  id TEXT PRIMARY KEY
  name TEXT NOT NULL
  kind TEXT NOT NULL            -- dash_scope | open_ai | open_ai_compatible | fun_asr
  base_url TEXT NOT NULL        -- normalized per kind
  api_key TEXT NOT NULL DEFAULT ''
  created_at TEXT NOT NULL
  updated_at TEXT NOT NULL

provider_models
  id TEXT PRIMARY KEY
  provider_id TEXT NOT NULL REFERENCES model_providers(id) ON DELETE CASCADE
  model_type TEXT NOT NULL CHECK(model_type IN ('speech', 'text'))
  model_id TEXT NOT NULL
  input_token_budget INTEGER    -- required for text, NULL for speech
  max_output_tokens INTEGER     -- required for text, NULL for speech
  created_at TEXT NOT NULL
  updated_at TEXT NOT NULL
  UNIQUE(provider_id, model_type, model_id)
```

Settings keys:

| Key | References | Replaces |
|---|---|---|
| `transcription_model_id` | `provider_models.id`, speech | `active_asr_provider_id` |
| `ai_document_model_id` | `provider_models.id`, text | `active_llm_provider_id` |
| `voiceprint_provider_id` | `model_providers.id`, `fun_asr` | unchanged key; now points at the new table |
| `recording_title_model_id` | `provider_models.id`, text | new; see [`recording-titles.md`](recording-titles.md) |

Invariants:

- Rust validates on write that a referenced model exists and has the required
  type, and that `voiceprint_provider_id` names a `fun_asr` provider.
- `provider_models.model_type` must be allowed by the owning provider's kind.
- A model's type and its provider's kind cannot change after creation. Name,
  endpoint, API key, model ID, and text-model limits can be edited.
- React receives `hasApiKey` and never the stored key, as today.

History rows keep their existing snapshot columns. `transcriptions.provider_id`
and `ai_document_versions.provider_id` now hold `model_providers.id`. The
`provider_name`, `provider_kind`, and `model_id` snapshots stay as text, so
history displays the same values after the migration.

## Runtime Resolution

- **Starting a transcription.** Manual and automatic transcription use
  `transcription_model_id`; the transcription dialog has no model choice, as
  today. `start_transcription` and `get_transcription_options` take a
  `modelRef` instead of a provider id. The generation snapshots the owning
  provider's id, name, and kind, plus the model ID text, exactly as today.
- **Resuming or cancelling a transcription.** Rust reads the snapshotted
  `provider_id`, loads that provider's current endpoint and API key, and keeps
  the snapshotted model ID. This is the existing behavior, which is why the
  migration must keep provider ids.
- **Generating an AI document.** The request carries an optional
  `modelRef` (`provider_models.id`) and otherwise uses `ai_document_model_id`.
  It replaces today's `providerId` plus free-text `modelId` override, so a
  model must be added to its provider before the dialog can use it. The token
  budget check reads the selected model's `input_token_budget`. The version
  snapshots the provider id, name, kind, and model ID as today.
- **Voiceprint analysis.** The "声纹提取服务" select in the voiceprint
  workspace keeps choosing a `fun_asr` provider. Resolution keeps today's
  order: an explicit provider, then `voiceprint_provider_id`, then the
  provider of `transcription_model_id` when it is `fun_asr`.
- **Readiness.** A model is usable when its provider has the endpoint and key
  its type requires; today's `llmProviderReady` rule (an OpenAI endpoint needs
  a key) moves to the provider. Feature selects disable models whose provider
  is not ready and label them "缺少 API Key".

## Deletion Rules

Deleting is blocked while something depends on the target. This replaces
today's behavior of clearing the default setting and turning off automatic
transcription, which could silently stop automatic work.

| Target | Blocked when | Message example |
|---|---|---|
| Model | A feature setting references it | "正在被语音转写使用，请先在语音转写中改选其他模型" |
| Model | A queued or running transcription or AI version uses its provider and model ID | "仍有正在进行的任务使用该模型，请先取消任务" |
| Provider | Any of its models is blocked, or `voiceprint_provider_id` references it | Names the first blocking feature |

Deleting an unblocked provider deletes its models. Completed history keeps its
text snapshots, and `ai_document_versions.provider_id` becomes `NULL` as it
does today.

## Migration

The migration runs at startup when either legacy table, `asr_providers` or
`llm_providers`, exists. It converts each legacy row into one provider and one
model, keeps the legacy id as the provider id, and never merges rows. The base
schema stops creating the legacy tables, so the migration does not run again
after it commits.

```mermaid
flowchart TD
    Start[Startup migration] --> Exists{asr_providers or llm_providers present?}
    Exists -- no --> Done[Nothing to do]
    Exists -- yes --> Backup[Copy the database file next to it]
    Backup --> Tx[Begin transaction, foreign keys off]
    Tx --> Asr[Each ASR row: provider with same id and kind, plus one speech model]
    Asr --> Llm[Each LLM row: provider with same id and kind, plus one text model with its limits]
    Llm --> Collide{LLM id already used by an ASR row?}
    Collide -- yes --> NewId[Give the LLM provider a new id and rewrite its references]
    Collide -- no --> Settings
    NewId --> Settings[Map active_asr_provider_id and active_llm_provider_id to the new model ids]
    Settings --> Versions[Rebuild ai_document_versions so provider_id references model_providers]
    Versions --> Drop[Drop asr_providers and llm_providers]
    Drop --> Check{foreign_key_check clean?}
    Check -- yes --> Commit[Commit, foreign keys on]
    Check -- no --> Rollback[Roll back, keep legacy tables, report the error]
```

Details:

- The backup is written with `VACUUM INTO` to
  `<database>.before-model-providers.bak` next to the database. An existing
  backup from an earlier, rolled-back attempt is kept. If the backup cannot be
  written, the migration does not run and startup reports the error.
- Legacy kinds map one to one: ASR `fun_asr`, `open_ai_compatible`, and
  `dash_scope`; LLM `open_ai` and `open_ai_compatible`. A legacy LLM row that
  points at Alibaba's compatible-mode URL stays `open_ai_compatible`. The user
  may recreate it as 阿里云百炼 later.
- Provider names are kept. When two migrated providers would show the same
  name, the list shows their types, so no rename is needed.
- Collisions between ASR and LLM ids are not expected because both are UUIDs.
  The rewrite path exists so the migration never fails on that case.
- Downgrading to an older Nota version is not supported: an older version
  would recreate empty legacy tables. Restoring the backup is the manual way
  back.
- The `ai_document_versions` rebuild copies the stored table definition and
  only retargets its provider foreign key, so columns added by earlier
  migrations are kept. Version references to providers that no longer exist
  become `NULL`, matching `ON DELETE SET NULL`. Only the rebuilt table and
  `provider_models` are checked with `PRAGMA foreign_key_check`.

## Interaction

### Settings navigation

The sidebar becomes 录音与保存, 语音转写, AI 文档, 模型供应商, 快捷键, 诊断,
关于. "模型供应商" is a top-level tab. The sub-routes `asrProviders` and
`llmProviders` are removed, together with the "管理转写服务" and "管理模型服务"
cards. The first-run checklist's optional transcription step opens
"模型供应商" and counts speech models instead of ASR providers.

### 模型供应商 tab

It reuses the existing `ProviderManagerShell`: a provider list on the left
and the selected provider's detail on the right.

- **Provider list.** Each row shows the name and the type, plus "缺少 API Key"
  when the provider is not ready. Providers that hold the same API key show
  "与 X 使用相同的 API Key". Rust computes this hint and returns provider
  names only, never the key.
- **Adding a provider.** 添加 appends a "填写中" draft to the end of the list
  and selects it. 取消添加 discards the draft and shows the provider that was
  selected before, or the empty state when none exists. A draft that still
  matches its type's preset counts as unedited, so trying types and
  cancelling asks for no confirmation; an edited draft asks first. 保存供应商
  is available for an unedited draft because the presets are valid. The user
  picks a type first. The form then shows only the fields that type needs,
  with today's presets:
  - 阿里云百炼: API Key (required) and API 地址 (defaults to the shared China
    host, with the existing workspace-domain hint);
  - OpenAI: API Key (required for the official endpoint) and API 地址 (defaults to the official root);
  - OpenAI 兼容: API 地址 and API Key (may be empty);
  - Nota ASR Server: 服务地址 and API Key (may be empty).
- **Provider detail.** Name, endpoint, and API key fields, the save and delete
  actions, and the type's privacy note: today's DashScope upload warning and
  the OpenAI `store: false` note. The type is shown but cannot be changed
  after creation. Models can be added once the provider is saved; saving a
  provider without models opens the add-model form.
- **Models.** Below the provider fields, a list of its models. Each row shows
  the model ID, a 语音 or 文本 badge, one badge per feature that uses it
  ("默认转写模型", "默认文档模型", "标题模型"), and labeled 测试, 编辑, and 删除
  buttons. A model test uses
  the provider form's current values, so an unsaved endpoint or key can be
  tried before saving. Rust's deletion messages appear under the list.
- **Adding a model.** The model type control offers only the types the
  provider allows and is hidden when only one is allowed.
  - 模型 ID: free text, plus "从供应商获取" when the type supports
    discovery. 阿里云百炼 speech models use a fixed list, as today.
  - Text models also show 最大输入 tokens and 最大输出 tokens, with today's
    defaults and minimums.
- **First model of a type.** When the feature setting for that type is empty,
  saving the first ready model of that type selects it, matching today's
  auto-select on first save.
- **Unsaved edits.** The existing dirty guard and confirmation apply to both
  provider and model edits.

### Feature pages

- 语音转写: "默认转写模型" is one select with an `optgroup` per provider,
  listing only speech models, for example "阿里云百炼 / qwen-audio-…".
  Clearing it also turns off automatic transcription, as today. When no
  speech model exists, the select is disabled and a link opens "模型供应商".
- AI 文档: "默认文档模型", the same grouped select for text models.
- The AI document generation dialog replaces its "Provider" select and
  free-text "模型" input with one grouped select of ready text models.
- The voiceprint workspace's "声纹提取服务" select lists Nota ASR Server
  providers, as today.

### Terminology

User-visible text uses "供应商" for providers and "模型" for models:

- "Provider" labels in the transcription dialog, the AI generation dialog,
  and the AI version metadata become "供应商";
- messages such as "当前 Provider 或模型不支持热词" become
  "当前供应商或模型不支持热词";
- type labels are 阿里云百炼, OpenAI, OpenAI 兼容, and Nota ASR Server. The
  API style (Responses API or Chat Completions) stays visible only in the AI
  version metadata and the request preview.

Messages that quote a provider's own response, such as "Provider 返回…",
also use "供应商".

## IPC

Commands replaced:

| Removed | Added |
|---|---|
| `list_asr_providers`, `list_llm_providers` | `list_model_providers` (providers with their models) |
| `save_asr_provider`, `save_llm_provider` | `save_model_provider`, `save_provider_model` |
| `delete_asr_provider`, `delete_llm_provider` | `delete_model_provider`, `delete_provider_model` |
| `test_asr_provider`, `test_llm_provider` | `test_provider_model` |
| `list_asr_models`, `list_llm_models` | `discover_provider_models(provider, modelType)` |
| `set_active_asr_provider`, `set_active_llm_provider` | `set_feature_model(feature, modelRef \| null)` |

Changed signatures:

- `start_transcription` and `get_transcription_options` take an optional
  `modelRef` instead of a provider id.
- `AiGenerationDraftRequest` replaces `providerId` and `modelId` with
  `modelRef`.
- `AppSettings` replaces `activeAsrProviderId` and `activeLlmProviderId`
  with `transcriptionModelId` and `aiDocumentModelId`.
- `identify_recording_speakers` keeps its optional provider id.

- Connection tests stay per model, because both current tests already send a
  request with a specific model: the LLM test asks the model for "OK", and the
  ASR test checks health and model readiness.
- Probe requests keep the existing `AsrApiKeyUpdate` semantics (`keep`,
  `replace`, `clear`) so an unsaved provider can be tested before saving.
- Rust and TypeScript types change together. `TranscriptionOptions` keeps its
  current fields.

## Diagnostics

Logs may record provider and model ids, provider kind, model type, model ID,
and migration counts. They never record API keys, authorization headers, or
request bodies, as today.

## Acceptance

Automated tests:

- migration converts ASR and LLM rows into providers and models with the same
  ids, maps both default settings, rebuilds `ai_document_versions`, preserves
  history snapshots, and leaves no legacy table;
- migration rolls back and keeps legacy tables when a foreign-key check fails;
- migration handles an ASR and LLM id collision;
- a model type not allowed by the provider kind is rejected;
- feature settings reject a model of the wrong type;
- deleting a referenced model or provider is blocked with the feature named,
  and deleting an unreferenced provider removes its models;
- a resumed DashScope transcription loads the migrated provider's key by the
  snapshotted provider id;
- the settings tab lists providers with their models, adds a model of each
  allowed type, and the feature selects list only models of the right type,
  grouped by provider;
- stored API keys stay masked, and an unsaved provider can be tested;
- the same-key hint appears without the key reaching React;
- the AI generation dialog offers only ready text models and checks the
  selected model's token budget.

Existing provider tests in `SettingsWorkspace.test.tsx`, `App.test.tsx`, and
`AiDocumentsPanel.test.tsx` move to the new tab and selects; the transcription,
segmentation, and voiceprint tests keep their behavior.

Manual acceptance uses a database with existing ASR and LLM providers: after
upgrade, transcription, voiceprint analysis, and AI generation keep working
without reconfiguration, and one 阿里云百炼 provider can serve both a speech
model and a text model with a single API key.
