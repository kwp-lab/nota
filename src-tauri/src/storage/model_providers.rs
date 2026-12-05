//! Model providers hold a connection and its API key. Each provider owns
//! speech and text models, and feature settings reference one model. See
//! `docs/model-providers.md`.

use super::Storage;
use crate::models::{
    AppSettings, AsrApiKeyUpdate, AsrProvider, AsrProviderCredentials, FeatureModel, LlmProvider,
    LlmProviderCredentials, LlmProviderKind, ModelProvider, ModelProviderKind, ModelProviderProbe,
    ModelType, ProviderModel, ProviderModelProbeRequest, SaveModelProviderRequest,
    SaveProviderModelRequest,
};
use anyhow::{Context, Result, bail};
use chrono::Utc;
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::HashSet;
use std::path::Path;

/// The only DashScope speech model the file-transcription adapter supports.
pub const DASHSCOPE_SPEECH_MODEL: &str = "qwen-audio-3.0-asr-flash-filetrans";
pub const DASHSCOPE_DEFAULT_API_ROOT: &str = "https://dashscope.aliyuncs.com/api/v1";
pub const DEFAULT_INPUT_TOKEN_BUDGET: u32 = 32_768;
pub const DEFAULT_MAX_OUTPUT_TOKENS: u32 = 4_096;

const ACTIVE_TRANSCRIPTION_STATUSES: &str = "('queued', 'preparing', 'transcribing')";
const ACTIVE_GENERATION_STATUSES: &str = "('queued', 'generating')";

#[derive(Debug, Clone)]
struct ProviderRow {
    id: String,
    name: String,
    kind: ModelProviderKind,
    base_url: String,
    api_key: String,
    created_at: String,
    updated_at: String,
}

const PROVIDER_COLUMNS: &str = "id, name, kind, base_url, api_key, created_at, updated_at";
const MODEL_COLUMNS: &str = "id, provider_id, model_type, model_id, input_token_budget,
     max_output_tokens, created_at, updated_at";

fn provider_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ProviderRow> {
    Ok(ProviderRow {
        id: row.get(0)?,
        name: row.get(1)?,
        kind: ModelProviderKind::from_str(&row.get::<_, String>(2)?),
        base_url: row.get(3)?,
        api_key: row.get(4)?,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

fn optional_u32(value: Option<i64>) -> Option<u32> {
    value.map(|value| value.clamp(0, u32::MAX as i64) as u32)
}

fn model_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ProviderModel> {
    Ok(ProviderModel {
        id: row.get(0)?,
        provider_id: row.get(1)?,
        model_type: ModelType::from_str(&row.get::<_, String>(2)?),
        model_id: row.get(3)?,
        input_token_budget: optional_u32(row.get(4)?),
        max_output_tokens: optional_u32(row.get(5)?),
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
    })
}

fn find_provider_row(connection: &Connection, id: &str) -> Result<Option<ProviderRow>> {
    Ok(connection
        .query_row(
            &format!("SELECT {PROVIDER_COLUMNS} FROM model_providers WHERE id = ?1"),
            [id],
            provider_from_row,
        )
        .optional()?)
}

fn find_model_row(connection: &Connection, id: &str) -> Result<Option<ProviderModel>> {
    Ok(connection
        .query_row(
            &format!("SELECT {MODEL_COLUMNS} FROM provider_models WHERE id = ?1"),
            [id],
            model_from_row,
        )
        .optional()?)
}

fn model_type_label(model_type: ModelType) -> &'static str {
    match model_type {
        ModelType::Speech => "语音",
        ModelType::Text => "文本",
    }
}

/// Normalizes a provider endpoint with the rules of its type.
pub fn normalize_endpoint(kind: ModelProviderKind, value: &str) -> Result<String> {
    match kind {
        ModelProviderKind::DashScope => {
            let value = if value.trim().is_empty() {
                DASHSCOPE_DEFAULT_API_ROOT
            } else {
                value
            };
            crate::asr::normalize_provider_base_url(
                crate::models::AsrProviderKind::DashScope,
                value,
            )
        }
        ModelProviderKind::FunAsr => {
            crate::asr::normalize_provider_base_url(crate::models::AsrProviderKind::FunAsr, value)
        }
        ModelProviderKind::OpenAi => {
            crate::ai::normalize_provider_base_url(LlmProviderKind::OpenAi, value)
        }
        ModelProviderKind::OpenAiCompatible => {
            crate::ai::normalize_provider_base_url(LlmProviderKind::OpenAiCompatible, value)
        }
    }
}

/// DashScope serves Chat Completions under `/compatible-mode/v1` on the same
/// trusted host as its native `/api/v1` root.
fn dashscope_text_root(api_root: &str) -> String {
    let base = api_root.trim().trim_end_matches('/');
    match base.strip_suffix("/api/v1") {
        Some(host) => format!("{host}/compatible-mode/v1"),
        None => format!("{base}/compatible-mode/v1"),
    }
}

fn speech_credentials_from(row: &ProviderRow, model_id: String) -> Result<AsrProviderCredentials> {
    let Some(kind) = row.kind.speech_kind() else {
        bail!("供应商“{}”不支持语音模型", row.name);
    };
    Ok(AsrProviderCredentials {
        provider: AsrProvider {
            id: row.id.clone(),
            name: row.name.clone(),
            kind,
            base_url: row.base_url.clone(),
            model_id,
            has_api_key: !row.api_key.is_empty(),
            capabilities: kind.capabilities(),
            created_at: row.created_at.clone(),
            updated_at: row.updated_at.clone(),
        },
        api_key: row.api_key.clone(),
    })
}

fn text_credentials_from(
    row: &ProviderRow,
    model_id: String,
    input_token_budget: Option<u32>,
    max_output_tokens: Option<u32>,
) -> Result<LlmProviderCredentials> {
    let Some(kind) = row.kind.text_kind() else {
        bail!("供应商“{}”不支持文本模型", row.name);
    };
    let base_url = if row.kind == ModelProviderKind::DashScope {
        dashscope_text_root(&row.base_url)
    } else {
        row.base_url.clone()
    };
    Ok(LlmProviderCredentials {
        provider: LlmProvider {
            id: row.id.clone(),
            name: row.name.clone(),
            kind,
            base_url,
            model_id,
            input_token_budget: input_token_budget.unwrap_or(DEFAULT_INPUT_TOKEN_BUDGET),
            max_output_tokens: max_output_tokens.unwrap_or(DEFAULT_MAX_OUTPUT_TOKENS),
            has_api_key: !row.api_key.is_empty(),
            created_at: row.created_at.clone(),
            updated_at: row.updated_at.clone(),
        },
        api_key: row.api_key.clone(),
    })
}

fn resolve_api_key(update: AsrApiKeyUpdate, existing: Option<&str>) -> String {
    match update {
        AsrApiKeyUpdate::Keep => existing.unwrap_or_default().to_owned(),
        AsrApiKeyUpdate::Replace { value } => value.trim().to_owned(),
        AsrApiKeyUpdate::Clear => String::new(),
    }
}

fn validate_text_limits(
    input_token_budget: Option<u32>,
    max_output_tokens: Option<u32>,
) -> Result<(u32, u32)> {
    let input = input_token_budget.context("文本模型必须填写最大输入 tokens")?;
    let output = max_output_tokens.context("文本模型必须填写最大输出 tokens")?;
    if !(1_024..=2_000_000).contains(&input) {
        bail!("最大输入 tokens 必须在 1024 到 2000000 之间");
    }
    if !(256..=131_072).contains(&output) {
        bail!("最大输出 tokens 必须在 256 到 131072 之间");
    }
    Ok((input, output))
}

/// Rejects deleting a model while a feature setting or an active job uses it.
fn ensure_model_deletable(connection: &Connection, model: &ProviderModel) -> Result<()> {
    for feature in FeatureModel::ALL {
        let referenced = connection
            .query_row(
                "SELECT 1 FROM settings WHERE key = ?1 AND value = ?2",
                params![feature.setting_key(), model.id],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if referenced {
            let label = feature.label();
            bail!(
                "模型“{}”正在被{label}使用，请先在{label}中改选其他模型",
                model.model_id
            );
        }
    }
    let active: i64 = match model.model_type {
        ModelType::Speech => connection.query_row(
            &format!(
                "SELECT COUNT(*) FROM transcriptions
                 WHERE provider_id = ?1 AND model_id = ?2 AND status IN {ACTIVE_TRANSCRIPTION_STATUSES}"
            ),
            params![model.provider_id, model.model_id],
            |row| row.get(0),
        )?,
        ModelType::Text => connection.query_row(
            &format!(
                "SELECT COUNT(*) FROM ai_document_versions
                 WHERE provider_id = ?1 AND model_id = ?2 AND status IN {ACTIVE_GENERATION_STATUSES}"
            ),
            params![model.provider_id, model.model_id],
            |row| row.get(0),
        )?,
    };
    if active > 0 {
        bail!(
            "仍有正在进行的任务使用模型“{}”，请先取消任务",
            model.model_id
        );
    }
    Ok(())
}

impl Storage {
    pub fn list_model_providers(&self) -> Result<Vec<ModelProvider>> {
        let connection = self.connection.lock();
        let providers = connection
            .prepare(&format!(
                "SELECT {PROVIDER_COLUMNS} FROM model_providers
                 ORDER BY name COLLATE NOCASE, created_at"
            ))?
            .query_map([], provider_from_row)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let models = connection
            .prepare(&format!(
                "SELECT {MODEL_COLUMNS} FROM provider_models
                 ORDER BY model_type, model_id COLLATE NOCASE, created_at"
            ))?
            .query_map([], model_from_row)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(providers
            .iter()
            .map(|provider| ModelProvider {
                id: provider.id.clone(),
                name: provider.name.clone(),
                kind: provider.kind,
                base_url: provider.base_url.clone(),
                has_api_key: !provider.api_key.is_empty(),
                shared_key_with: if provider.api_key.is_empty() {
                    Vec::new()
                } else {
                    providers
                        .iter()
                        .filter(|other| {
                            other.id != provider.id && other.api_key == provider.api_key
                        })
                        .map(|other| other.name.clone())
                        .collect()
                },
                models: models
                    .iter()
                    .filter(|model| model.provider_id == provider.id)
                    .cloned()
                    .collect(),
                created_at: provider.created_at.clone(),
                updated_at: provider.updated_at.clone(),
            })
            .collect())
    }

    fn model_provider(&self, id: &str) -> Result<ModelProvider> {
        self.list_model_providers()?
            .into_iter()
            .find(|provider| provider.id == id)
            .context("找不到该供应商")
    }

    pub fn save_model_provider(&self, request: SaveModelProviderRequest) -> Result<ModelProvider> {
        let name = request.name.trim();
        if name.is_empty() {
            bail!("供应商名称不能为空");
        }
        if name.chars().count() > 80 {
            bail!("供应商名称不能超过 80 个字符");
        }
        let base_url = normalize_endpoint(request.kind, &request.base_url)?;
        let id = request
            .id
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        let now = Utc::now().to_rfc3339();
        {
            let connection = self.connection.lock();
            let existing = find_provider_row(&connection, &id)?;
            if let Some(existing) = &existing
                && existing.kind != request.kind
            {
                bail!("供应商类型创建后不能修改");
            }
            let api_key = resolve_api_key(
                request.api_key,
                existing.as_ref().map(|row| row.api_key.as_str()),
            );
            let created_at = existing
                .map(|row| row.created_at)
                .unwrap_or_else(|| now.clone());
            connection.execute(
                "INSERT INTO model_providers
                 (id, name, kind, base_url, api_key, created_at, updated_at)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(id) DO UPDATE SET
                   name = excluded.name,
                   base_url = excluded.base_url,
                   api_key = excluded.api_key,
                   updated_at = excluded.updated_at",
                params![
                    id,
                    name,
                    request.kind.as_str(),
                    base_url,
                    api_key,
                    created_at,
                    now
                ],
            )?;
            connection.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
        }
        self.model_provider(&id)
    }

    pub fn delete_model_provider(&self, id: &str) -> Result<()> {
        let mut connection = self.connection.lock();
        let transaction = connection.transaction()?;
        let provider = find_provider_row(&transaction, id)?.context("找不到该供应商")?;
        let models = transaction
            .prepare(&format!(
                "SELECT {MODEL_COLUMNS} FROM provider_models WHERE provider_id = ?1"
            ))?
            .query_map([id], model_from_row)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        for model in &models {
            ensure_model_deletable(&transaction, model)?;
        }
        let voiceprint = transaction
            .query_row(
                "SELECT 1 FROM settings WHERE key = 'voiceprint_provider_id' AND value = ?1",
                [id],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if voiceprint {
            bail!(
                "供应商“{}”正在被声纹提取使用，请先在声纹管理中改选其他服务",
                provider.name
            );
        }
        let active_transcriptions: i64 = transaction.query_row(
            &format!(
                "SELECT COUNT(*) FROM transcriptions
                 WHERE provider_id = ?1 AND status IN {ACTIVE_TRANSCRIPTION_STATUSES}"
            ),
            [id],
            |row| row.get(0),
        )?;
        let active_generations: i64 = transaction.query_row(
            &format!(
                "SELECT COUNT(*) FROM ai_document_versions
                 WHERE provider_id = ?1 AND status IN {ACTIVE_GENERATION_STATUSES}"
            ),
            [id],
            |row| row.get(0),
        )?;
        if active_transcriptions + active_generations > 0 {
            bail!("该供应商仍有正在进行的任务，请先取消任务");
        }
        transaction.execute("DELETE FROM model_providers WHERE id = ?1", [id])?;
        transaction.commit()?;
        connection.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
        Ok(())
    }

    pub fn save_provider_model(&self, request: SaveProviderModelRequest) -> Result<ProviderModel> {
        let model_id = request.model_id.trim();
        if model_id.is_empty() {
            bail!("模型 ID 不能为空");
        }
        if model_id.chars().count() > 200 {
            bail!("模型 ID 不能超过 200 个字符");
        }
        let connection = self.connection.lock();
        let provider =
            find_provider_row(&connection, &request.provider_id)?.context("找不到该供应商")?;
        if !provider.kind.allows(request.model_type) {
            bail!(
                "供应商“{}”不支持{}模型",
                provider.name,
                model_type_label(request.model_type)
            );
        }
        if provider.kind == ModelProviderKind::DashScope
            && request.model_type == ModelType::Speech
            && model_id != DASHSCOPE_SPEECH_MODEL
        {
            bail!("阿里云百炼语音模型当前仅支持 {DASHSCOPE_SPEECH_MODEL}");
        }
        let (input_token_budget, max_output_tokens) = match request.model_type {
            ModelType::Text => {
                let (input, output) =
                    validate_text_limits(request.input_token_budget, request.max_output_tokens)?;
                (Some(input), Some(output))
            }
            ModelType::Speech => (None, None),
        };
        let id = request
            .id
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        let existing = find_model_row(&connection, &id)?;
        if let Some(existing) = &existing
            && (existing.provider_id != request.provider_id
                || existing.model_type != request.model_type)
        {
            bail!("模型的供应商和类型创建后不能修改");
        }
        let duplicate = connection
            .query_row(
                "SELECT 1 FROM provider_models
                 WHERE provider_id = ?1 AND model_type = ?2 AND model_id = ?3 AND id != ?4",
                params![
                    request.provider_id,
                    request.model_type.as_str(),
                    model_id,
                    id
                ],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if duplicate {
            bail!(
                "该供应商下已有相同的{}模型",
                model_type_label(request.model_type)
            );
        }
        let now = Utc::now().to_rfc3339();
        let created_at = existing
            .map(|model| model.created_at)
            .unwrap_or_else(|| now.clone());
        connection.execute(
            "INSERT INTO provider_models
             (id, provider_id, model_type, model_id, input_token_budget,
              max_output_tokens, created_at, updated_at)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(id) DO UPDATE SET
               model_id = excluded.model_id,
               input_token_budget = excluded.input_token_budget,
               max_output_tokens = excluded.max_output_tokens,
               updated_at = excluded.updated_at",
            params![
                id,
                request.provider_id,
                request.model_type.as_str(),
                model_id,
                input_token_budget,
                max_output_tokens,
                created_at,
                now
            ],
        )?;
        find_model_row(&connection, &id)?.context("找不到该模型")
    }

    pub fn delete_provider_model(&self, id: &str) -> Result<()> {
        let mut connection = self.connection.lock();
        let transaction = connection.transaction()?;
        let model = find_model_row(&transaction, id)?.context("找不到该模型")?;
        ensure_model_deletable(&transaction, &model)?;
        transaction.execute("DELETE FROM provider_models WHERE id = ?1", [id])?;
        transaction.commit()?;
        Ok(())
    }

    pub fn provider_model(&self, id: &str) -> Result<ProviderModel> {
        find_model_row(&self.connection.lock(), id)?
            .context("找不到该模型，请在模型供应商中重新选择")
    }

    fn model_with_provider(&self, model_ref: &str) -> Result<(ProviderModel, ProviderRow)> {
        let connection = self.connection.lock();
        let model = find_model_row(&connection, model_ref)?
            .context("找不到该模型，请在模型供应商中重新选择")?;
        let provider =
            find_provider_row(&connection, &model.provider_id)?.context("找不到该模型的供应商")?;
        Ok((model, provider))
    }

    /// Resolves a speech model into the credentials the ASR adapters use.
    pub fn speech_credentials(&self, model_ref: &str) -> Result<AsrProviderCredentials> {
        let (model, provider) = self.model_with_provider(model_ref)?;
        if model.model_type != ModelType::Speech {
            bail!("所选模型不是语音模型");
        }
        speech_credentials_from(&provider, model.model_id)
    }

    /// Resolves a text model into the credentials the LLM client uses.
    pub fn text_credentials(&self, model_ref: &str) -> Result<LlmProviderCredentials> {
        let (model, provider) = self.model_with_provider(model_ref)?;
        if model.model_type != ModelType::Text {
            bail!("所选模型不是文本模型");
        }
        text_credentials_from(
            &provider,
            model.model_id,
            model.input_token_budget,
            model.max_output_tokens,
        )
    }

    /// Loads a speech-capable provider by id without a model. Callers that
    /// resume a transcription take the model ID from the generation snapshot.
    pub fn find_asr_provider(&self, provider_id: &str) -> Result<AsrProviderCredentials> {
        let provider = find_provider_row(&self.connection.lock(), provider_id)?
            .context("找不到该供应商，转写任务关联的配置可能已被删除")?;
        speech_credentials_from(&provider, String::new())
    }

    /// The provider id and type that own a model.
    pub fn model_provider_kind(&self, model_ref: &str) -> Result<(String, ModelProviderKind)> {
        let (_, provider) = self.model_with_provider(model_ref)?;
        Ok((provider.id, provider.kind))
    }

    fn probe_provider(&self, probe: ModelProviderProbe) -> Result<ProviderRow> {
        let existing = match probe.id.as_deref().filter(|value| !value.trim().is_empty()) {
            Some(id) => {
                Some(find_provider_row(&self.connection.lock(), id)?.context("找不到该供应商")?)
            }
            None => None,
        };
        let now = Utc::now().to_rfc3339();
        Ok(ProviderRow {
            id: existing
                .as_ref()
                .map(|row| row.id.clone())
                .unwrap_or_default(),
            name: existing
                .as_ref()
                .map(|row| row.name.clone())
                .unwrap_or_else(|| "未保存的供应商".into()),
            kind: probe.kind,
            base_url: normalize_endpoint(probe.kind, &probe.base_url)?,
            api_key: resolve_api_key(
                probe.api_key,
                existing.as_ref().map(|row| row.api_key.as_str()),
            ),
            created_at: existing
                .as_ref()
                .map(|row| row.created_at.clone())
                .unwrap_or_else(|| now.clone()),
            updated_at: now,
        })
    }

    /// Credentials for testing a possibly unsaved speech model.
    pub fn probe_speech_credentials(
        &self,
        request: ProviderModelProbeRequest,
    ) -> Result<AsrProviderCredentials> {
        let provider = self.probe_provider(request.provider)?;
        speech_credentials_from(&provider, request.model_id.trim().to_owned())
    }

    /// Credentials for testing a possibly unsaved text model.
    pub fn probe_text_credentials(
        &self,
        request: ProviderModelProbeRequest,
    ) -> Result<LlmProviderCredentials> {
        let provider = self.probe_provider(request.provider)?;
        text_credentials_from(
            &provider,
            request.model_id.trim().to_owned(),
            request.input_token_budget,
            request.max_output_tokens,
        )
    }

    /// Selects the model a feature uses. Clearing the transcription model
    /// also turns off automatic transcription.
    pub fn set_feature_model(
        &self,
        feature: FeatureModel,
        model_ref: Option<&str>,
    ) -> Result<AppSettings> {
        let model_ref = model_ref
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_owned);
        if let Some(id) = model_ref.as_deref() {
            let model = self.provider_model(id)?;
            if model.model_type != feature.model_type() {
                bail!("所选模型不能用于{}", feature.label());
            }
        }
        let mut settings = self.settings()?;
        match feature {
            FeatureModel::Transcription => {
                if model_ref.is_none() {
                    settings.auto_transcribe = false;
                }
                settings.transcription_model_id = model_ref;
            }
            FeatureModel::AiDocument => settings.ai_document_model_id = model_ref,
            FeatureModel::RecordingTitle => {
                if model_ref.is_none() {
                    settings.auto_title = false;
                }
                settings.recording_title_model_id = model_ref;
            }
        }
        self.save_settings(&settings)?;
        Ok(settings)
    }
}

fn table_exists(connection: &Connection, name: &str) -> Result<bool> {
    Ok(connection
        .query_row(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1",
            [name],
            |_| Ok(()),
        )
        .optional()?
        .is_some())
}

fn legacy_setting(connection: &Connection, key: &str) -> Result<Option<String>> {
    Ok(connection
        .query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| {
            row.get::<_, String>(0)
        })
        .optional()?
        .filter(|value| !value.trim().is_empty()))
}

struct LegacyRow {
    id: String,
    name: String,
    kind: String,
    base_url: String,
    api_key: String,
    model_id: String,
    input_token_budget: Option<i64>,
    max_output_tokens: Option<i64>,
    created_at: String,
    updated_at: String,
}

fn legacy_rows(connection: &Connection, table: &str, text: bool) -> Result<Vec<LegacyRow>> {
    let limits = if text {
        "input_token_budget, max_output_tokens"
    } else {
        "NULL, NULL"
    };
    let rows = connection
        .prepare(&format!(
            "SELECT id, name, kind, base_url, api_key, model_id, {limits}, created_at, updated_at
             FROM {table} ORDER BY created_at, id"
        ))?
        .query_map([], |row| {
            Ok(LegacyRow {
                id: row.get(0)?,
                name: row.get(1)?,
                kind: row.get(2)?,
                base_url: row.get(3)?,
                api_key: row.get(4)?,
                model_id: row.get(5)?,
                input_token_budget: row.get(6)?,
                max_output_tokens: row.get(7)?,
                created_at: row.get(8)?,
                updated_at: row.get(9)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// Inserts one legacy row as a provider plus, when it has a model ID, one
/// model. Returns the new model id.
fn insert_legacy_row(
    connection: &Connection,
    row: &LegacyRow,
    provider_id: &str,
    model_type: ModelType,
) -> Result<Option<String>> {
    connection.execute(
        "INSERT INTO model_providers
         (id, name, kind, base_url, api_key, created_at, updated_at)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            provider_id,
            row.name,
            ModelProviderKind::from_str(&row.kind).as_str(),
            row.base_url,
            row.api_key,
            row.created_at,
            row.updated_at
        ],
    )?;
    if row.model_id.trim().is_empty() {
        return Ok(None);
    }
    let model_id = uuid::Uuid::new_v4().to_string();
    let (input, output) = match model_type {
        ModelType::Text => (
            Some(
                row.input_token_budget
                    .unwrap_or(DEFAULT_INPUT_TOKEN_BUDGET as i64),
            ),
            Some(
                row.max_output_tokens
                    .unwrap_or(DEFAULT_MAX_OUTPUT_TOKENS as i64),
            ),
        ),
        ModelType::Speech => (None, None),
    };
    connection.execute(
        "INSERT INTO provider_models
         (id, provider_id, model_type, model_id, input_token_budget,
          max_output_tokens, created_at, updated_at)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            model_id,
            provider_id,
            model_type.as_str(),
            row.model_id.trim(),
            input,
            output,
            row.created_at,
            row.updated_at
        ],
    )?;
    Ok(Some(model_id))
}

/// Rebuilds `ai_document_versions` so its provider foreign key references
/// `model_providers` instead of the legacy `llm_providers` table.
fn retarget_ai_document_versions(connection: &Connection) -> Result<()> {
    let schema = connection
        .query_row(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ai_document_versions'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()?
        .unwrap_or_default();
    if !schema.contains("llm_providers") {
        return Ok(());
    }
    // The stored name may be quoted after an earlier rename, so replace
    // everything before the column list.
    let columns = schema
        .find('(')
        .filter(|_| schema.starts_with("CREATE TABLE"))
        .context("AI 文档版本表结构无法识别，无法迁移模型供应商")?;
    let rebuilt = format!(
        "CREATE TABLE ai_document_versions_rebuilt {}",
        &schema[columns..]
    )
    .replace(
        "REFERENCES llm_providers(id)",
        "REFERENCES model_providers(id)",
    );
    if rebuilt.contains("llm_providers") {
        bail!("AI 文档版本表结构无法识别，无法迁移模型供应商");
    }
    connection.execute_batch(&format!(
        "{rebuilt};
         INSERT INTO ai_document_versions_rebuilt SELECT * FROM ai_document_versions;
         DROP TABLE ai_document_versions;
         ALTER TABLE ai_document_versions_rebuilt RENAME TO ai_document_versions;"
    ))?;
    Ok(())
}

fn foreign_key_violation(connection: &Connection, table: &str) -> Result<bool> {
    Ok(connection
        .query_row(
            &format!("PRAGMA foreign_key_check({table})"),
            [],
            |_| Ok(()),
        )
        .optional()?
        .is_some())
}

/// Converts the legacy `asr_providers` and `llm_providers` tables into model
/// providers and models. Each legacy row becomes one provider with the same
/// id and one model; rows are never merged. The database is copied next to
/// itself first, and the whole conversion rolls back on any failure.
pub(super) fn migrate_legacy_providers(connection: &Connection, database: &Path) -> Result<()> {
    let has_asr = table_exists(connection, "asr_providers")?;
    let has_llm = table_exists(connection, "llm_providers")?;
    if !has_asr && !has_llm {
        return Ok(());
    }
    backup_before_migration(connection, database)?;
    connection.pragma_update(None, "foreign_keys", "OFF")?;
    let migrated = (|| -> Result<()> {
        connection.execute_batch("BEGIN IMMEDIATE;")?;
        let active_asr = legacy_setting(connection, "active_asr_provider_id")?;
        let active_llm = legacy_setting(connection, "active_llm_provider_id")?;
        let mut taken = HashSet::new();
        let mut transcription_model = None;
        let mut ai_document_model = None;
        if has_asr {
            for row in legacy_rows(connection, "asr_providers", false)? {
                let model = insert_legacy_row(connection, &row, &row.id, ModelType::Speech)?;
                if active_asr.as_deref() == Some(row.id.as_str()) {
                    transcription_model = model;
                }
                taken.insert(row.id);
            }
        }
        if has_llm {
            for row in legacy_rows(connection, "llm_providers", true)? {
                let provider_id = if taken.contains(&row.id) {
                    let replacement = uuid::Uuid::new_v4().to_string();
                    connection.execute(
                        "UPDATE ai_document_versions SET provider_id = ?1 WHERE provider_id = ?2",
                        params![replacement, row.id],
                    )?;
                    replacement
                } else {
                    row.id.clone()
                };
                let model = insert_legacy_row(connection, &row, &provider_id, ModelType::Text)?;
                if active_llm.as_deref() == Some(row.id.as_str()) {
                    ai_document_model = model;
                }
                taken.insert(provider_id);
            }
        }
        for (key, value) in [
            (
                FeatureModel::Transcription.setting_key(),
                transcription_model,
            ),
            (FeatureModel::AiDocument.setting_key(), ai_document_model),
        ] {
            connection.execute(
                "INSERT INTO settings(key, value) VALUES(?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key, value.unwrap_or_default()],
            )?;
        }
        connection.execute(
            "UPDATE settings SET value = 'false'
             WHERE key = 'auto_transcribe'
               AND NOT EXISTS(SELECT 1 FROM settings
                              WHERE key = 'transcription_model_id' AND value != '')",
            [],
        )?;
        connection.execute(
            "DELETE FROM settings WHERE key IN ('active_asr_provider_id', 'active_llm_provider_id')",
            [],
        )?;
        retarget_ai_document_versions(connection)?;
        connection.execute(
            "UPDATE ai_document_versions SET provider_id = NULL
             WHERE provider_id IS NOT NULL
               AND provider_id NOT IN (SELECT id FROM model_providers)",
            [],
        )?;
        connection.execute_batch(
            "DROP TABLE IF EXISTS asr_providers;
             DROP TABLE IF EXISTS llm_providers;",
        )?;
        if foreign_key_violation(connection, "ai_document_versions")?
            || foreign_key_violation(connection, "provider_models")?
        {
            bail!("模型供应商迁移后外键校验失败");
        }
        connection.execute_batch("COMMIT;")?;
        Ok(())
    })();
    if migrated.is_err() {
        let _ = connection.execute_batch("ROLLBACK;");
    }
    connection.pragma_update(None, "foreign_keys", "ON")?;
    migrated.context("模型供应商迁移失败，原有配置未改动")
}

/// Copies the database before the provider migration. An existing backup
/// from an earlier, rolled-back attempt already holds the pre-migration state
/// and is kept.
fn backup_before_migration(connection: &Connection, database: &Path) -> Result<()> {
    let Some(file_name) = database.file_name().and_then(|name| name.to_str()) else {
        return Ok(());
    };
    let backup = database.with_file_name(format!("{file_name}.before-model-providers.bak"));
    if backup.exists() {
        return Ok(());
    }
    connection
        .execute("VACUUM INTO ?1", [backup.to_string_lossy()])
        .context("迁移模型供应商前备份数据库失败")?;
    Ok(())
}

#[cfg(test)]
impl Storage {
    /// Saves a LAN Nota ASR Server provider with one speech model and
    /// returns the resolved speech provider.
    pub(crate) fn save_test_speech_provider(&self, api_key: AsrApiKeyUpdate) -> AsrProvider {
        let provider = self
            .save_model_provider(SaveModelProviderRequest {
                id: None,
                name: "LAN FunASR".into(),
                kind: ModelProviderKind::FunAsr,
                base_url: "http://127.0.0.1:8000/v1".into(),
                api_key,
            })
            .unwrap();
        let model = self
            .save_provider_model(SaveProviderModelRequest {
                id: None,
                provider_id: provider.id,
                model_type: ModelType::Speech,
                model_id: "sensevoice".into(),
                input_token_budget: None,
                max_output_tokens: None,
            })
            .unwrap();
        self.speech_credentials(&model.id).unwrap().provider
    }

    /// Saves an OpenAI provider with one text model and returns the resolved
    /// text provider.
    pub(crate) fn save_test_text_provider(&self, api_key: AsrApiKeyUpdate) -> LlmProvider {
        let provider = self
            .save_model_provider(SaveModelProviderRequest {
                id: None,
                name: "OpenAI".into(),
                kind: ModelProviderKind::OpenAi,
                base_url: "https://api.openai.com/v1".into(),
                api_key,
            })
            .unwrap();
        let model = self
            .save_provider_model(SaveProviderModelRequest {
                id: None,
                provider_id: provider.id,
                model_type: ModelType::Text,
                model_id: "test-model".into(),
                input_token_budget: Some(DEFAULT_INPUT_TOKEN_BUDGET),
                max_output_tokens: Some(DEFAULT_MAX_OUTPUT_TOKENS),
            })
            .unwrap();
        self.text_credentials(&model.id).unwrap().provider
    }
}
