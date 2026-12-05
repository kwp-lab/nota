import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Wifi,
} from "lucide-react";
import {
  DASHSCOPE_API_ROOT,
  DASHSCOPE_SPEECH_MODEL,
  DEFAULT_INPUT_TOKEN_BUDGET,
  DEFAULT_MAX_OUTPUT_TOKENS,
  OPENAI_API_ROOT,
  PROVIDER_KINDS,
  allowedModelTypes,
  modelTypeLabel,
  providerKindLabel,
  providerReady,
} from "../../../modelProviders";
import type {
  AsrApiKeyUpdate,
  DiscoveredModel,
  ModelProvider,
  ModelProviderKind,
  ModelType,
  ProviderModel,
  ProviderModelProbeRequest,
} from "../../../types";
import type { SettingsController } from "../hooks/useSettingsController";
import { InlineStatus, SelectControl, type ProviderFeedback } from "../SettingsPrimitives";
import type { SettingsModel } from "../types";
import { ProviderManagerShell, ResourceEmptyState } from "./ProviderManagerShell";

interface ProviderDraft {
  id: string | null;
  name: string;
  kind: ModelProviderKind;
  baseUrl: string;
  apiKey: string;
  hasApiKey: boolean;
}

interface ModelDraft {
  id: string | null;
  modelType: ModelType;
  modelId: string;
  inputTokenBudget: string;
  maxOutputTokens: string;
}

const KEY_MASK = "••••••••";

const providerPresets: Record<ModelProviderKind, { name: string; baseUrl: string }> = {
  dashScope: { name: "阿里云百炼", baseUrl: DASHSCOPE_API_ROOT },
  openAi: { name: "OpenAI", baseUrl: OPENAI_API_ROOT },
  openAiCompatible: { name: "OpenAI 兼容服务", baseUrl: "" },
  funAsr: { name: "本地 Nota ASR Server", baseUrl: "http://127.0.0.1:8000/v1" },
};

const newProviderDraft = (kind: ModelProviderKind = "dashScope"): ProviderDraft => ({
  id: null,
  name: providerPresets[kind].name,
  kind,
  baseUrl: providerPresets[kind].baseUrl,
  apiKey: "",
  hasApiKey: false,
});

const toProviderDraft = (provider: ModelProvider): ProviderDraft => ({
  id: provider.id,
  name: provider.name,
  kind: provider.kind,
  baseUrl: provider.baseUrl,
  apiKey: provider.hasApiKey ? KEY_MASK : "",
  hasApiKey: provider.hasApiKey,
});

const defaultModelId = (kind: ModelProviderKind, type: ModelType) => {
  if (kind === "dashScope" && type === "speech") return DASHSCOPE_SPEECH_MODEL;
  if (kind === "funAsr") return "sensevoice";
  if (kind === "openAi") return "gpt-5-mini";
  if (kind === "openAiCompatible" && type === "speech") return "whisper-1";
  return "";
};

const newModelDraft = (kind: ModelProviderKind, type?: ModelType): ModelDraft => {
  const modelType = type ?? allowedModelTypes(kind)[0];
  return {
    id: null,
    modelType,
    modelId: defaultModelId(kind, modelType),
    inputTokenBudget: String(DEFAULT_INPUT_TOKEN_BUDGET),
    maxOutputTokens: String(DEFAULT_MAX_OUTPUT_TOKENS),
  };
};

const toModelDraft = (model: ProviderModel): ModelDraft => ({
  id: model.id,
  modelType: model.modelType,
  modelId: model.modelId,
  inputTokenBudget: String(model.inputTokenBudget ?? DEFAULT_INPUT_TOKEN_BUDGET),
  maxOutputTokens: String(model.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS),
});

const keyUpdate = (draft: ProviderDraft): AsrApiKeyUpdate =>
  draft.hasApiKey && draft.apiKey === KEY_MASK
    ? { kind: "keep" }
    : draft.apiKey
      ? { kind: "replace", value: draft.apiKey }
      : { kind: "clear" };

const numberOrNull = (value: string) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && value.trim() ? Math.round(parsed) : null;
};

const probeRequest = (provider: ProviderDraft, model: ModelDraft): ProviderModelProbeRequest => ({
  provider: {
    id: provider.id,
    kind: provider.kind,
    baseUrl: provider.baseUrl,
    apiKey: keyUpdate(provider),
  },
  modelType: model.modelType,
  modelId: model.modelId,
  inputTokenBudget: model.modelType === "text" ? numberOrNull(model.inputTokenBudget) : null,
  maxOutputTokens: model.modelType === "text" ? numberOrNull(model.maxOutputTokens) : null,
});

const fixedModel = (kind: ModelProviderKind, type: ModelType) =>
  kind === "dashScope" && type === "speech";

const endpointLabel = (kind: ModelProviderKind) => (kind === "funAsr" ? "服务地址" : "API 地址");

const apiKeyPlaceholder = (kind: ModelProviderKind) => {
  if (kind === "dashScope") return "阿里云百炼 API Key（必填）";
  if (kind === "openAi") return "OpenAI 官方服务必填";
  return "按服务要求，可留空";
};

const feedbackIcon = (feedback: ProviderFeedback) =>
  feedback.tone === "loading" ? <LoaderCircle size={15} className="spinning" />
    : feedback.tone === "success" ? <CheckCircle2 size={15} />
      : <AlertTriangle size={15} />;

function FeedbackStatus(props: { feedback: ProviderFeedback | null }) {
  if (!props.feedback) return null;
  return (
    <InlineStatus tone={props.feedback.tone === "loading" ? "neutral" : props.feedback.tone}>
      {feedbackIcon(props.feedback)}
      <span>{props.feedback.message}</span>
    </InlineStatus>
  );
}

export function ModelProviderManager(props: {
  model: SettingsModel;
  controller: SettingsController;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const providers = props.model.modelProviders;
  const settings = props.model.settings;
  const first = providers[0];
  const [draft, setDraft] = useState<ProviderDraft | null>(first ? toProviderDraft(first) : null);
  const [baseline, setBaseline] = useState<ProviderDraft | null>(first ? toProviderDraft(first) : null);
  const [modelDraft, setModelDraft] = useState<ModelDraft | null>(null);
  const [discovered, setDiscovered] = useState<DiscoveredModel[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<ProviderFeedback | null>(null);
  const [modelFeedback, setModelFeedback] = useState<ProviderFeedback | null>(null);
  /** The saved provider to show again when adding a new one is cancelled. */
  const [returnToId, setReturnToId] = useState<string | null>(null);

  const isNewProvider = draft !== null && draft.id === null;
  // A new provider counts as edited only when it differs from its type's
  // preset, so switching types to look around needs no confirmation.
  const providerDirty = useMemo(
    () => draft !== null && JSON.stringify(draft) !== JSON.stringify(
      draft.id === null ? newProviderDraft(draft.kind) : baseline,
    ),
    [baseline, draft],
  );
  const savedProvider = providers.find((provider) => provider.id === draft?.id) ?? null;
  const savedModel = savedProvider?.models.find((model) => model.id === modelDraft?.id) ?? null;
  const modelDirty = modelDraft !== null && JSON.stringify(modelDraft)
    !== JSON.stringify(savedModel ? toModelDraft(savedModel) : null);
  const dirty = providerDirty || modelDirty;

  useEffect(() => props.onDirtyChange(dirty), [dirty, props.onDirtyChange]);
  useEffect(() => () => props.onDirtyChange(false), [props.onDirtyChange]);

  useEffect(() => {
    if (draft?.id && !providers.some((provider) => provider.id === draft.id)) {
      const next = providers[0] ? toProviderDraft(providers[0]) : null;
      setDraft(next);
      setBaseline(next);
      setModelDraft(null);
    }
  }, [draft?.id, providers]);

  const confirmDiscard = () => !dirty || confirm("供应商或模型配置尚未保存。放弃这些更改吗？");

  const selectProvider = (next: ProviderDraft) => {
    if (!confirmDiscard()) return;
    setDraft(next);
    setBaseline(next);
    setModelDraft(null);
    setDiscovered([]);
    setFeedback(null);
    setModelFeedback(null);
  };

  const addProvider = () => {
    if (!confirmDiscard()) return;
    if (draft?.id) setReturnToId(draft.id);
    selectProviderWithoutConfirm(newProviderDraft());
  };

  const selectProviderWithoutConfirm = (next: ProviderDraft | null) => {
    setDraft(next);
    setBaseline(next);
    setModelDraft(null);
    setDiscovered([]);
    setFeedback(null);
    setModelFeedback(null);
  };

  /** Discards a new provider and returns to the provider shown before it. */
  const cancelNewProvider = () => {
    if (providerDirty && !confirm("新供应商尚未保存。放弃添加吗？")) return;
    const previous = providers.find((provider) => provider.id === returnToId) ?? providers[0];
    selectProviderWithoutConfirm(previous ? toProviderDraft(previous) : null);
  };

  const changeDraft = (next: ProviderDraft) => {
    setDraft(next);
    setFeedback(null);
  };

  const changeKind = (kind: ModelProviderKind) => {
    if (!draft || draft.id) return;
    const preset = providerPresets[draft.kind];
    changeDraft({
      ...draft,
      kind,
      name: draft.name === preset.name ? providerPresets[kind].name : draft.name,
      baseUrl: providerPresets[kind].baseUrl,
    });
  };

  const saveProvider = async () => {
    if (!draft) return;
    setBusy(true);
    setFeedback({ tone: "loading", message: "正在保存供应商…" });
    try {
      const saved = await props.controller.saveModelProvider({
        id: draft.id,
        name: draft.name,
        kind: draft.kind,
        baseUrl: draft.baseUrl,
        apiKey: keyUpdate(draft),
      });
      const next = toProviderDraft(saved);
      setDraft(next);
      setBaseline(next);
      setFeedback({
        tone: providerReady(saved) ? "success" : "warning",
        message: providerReady(saved)
          ? "供应商已保存。"
          : "供应商已保存，但缺少必需的 API Key，暂时不能用于转写或生成。",
      });
      if (!saved.models.length) setModelDraft(newModelDraft(saved.kind));
    } catch (error) {
      setFeedback({ tone: "error", message: String(error) });
    } finally {
      setBusy(false);
    }
  };

  const deleteProvider = async () => {
    if (!draft?.id || !confirm(`删除供应商“${draft.name}”及其全部模型？`)) return;
    setBusy(true);
    try {
      await props.controller.deleteModelProvider(draft.id);
      setFeedback(null);
    } catch (error) {
      setFeedback({ tone: "error", message: String(error) });
    } finally {
      setBusy(false);
    }
  };

  const editModel = (next: ModelDraft) => {
    if (modelDirty && !confirm("模型配置尚未保存。放弃这些更改吗？")) return;
    setModelDraft(next);
    setDiscovered([]);
    setModelFeedback(null);
  };

  const saveModel = async () => {
    if (!draft?.id || !modelDraft) return;
    setBusy(true);
    setModelFeedback({ tone: "loading", message: "正在保存模型…" });
    try {
      await props.controller.saveProviderModel({
        id: modelDraft.id,
        providerId: draft.id,
        modelType: modelDraft.modelType,
        modelId: modelDraft.modelId,
        inputTokenBudget: modelDraft.modelType === "text"
          ? numberOrNull(modelDraft.inputTokenBudget)
          : null,
        maxOutputTokens: modelDraft.modelType === "text"
          ? numberOrNull(modelDraft.maxOutputTokens)
          : null,
      });
      setModelDraft(null);
      setDiscovered([]);
      setModelFeedback({ tone: "success", message: "模型已保存。" });
    } catch (error) {
      setModelFeedback({ tone: "error", message: String(error) });
    } finally {
      setBusy(false);
    }
  };

  const deleteModel = async (model: ProviderModel) => {
    if (!confirm(`删除模型“${model.modelId}”？`)) return;
    setBusy(true);
    try {
      await props.controller.deleteProviderModel(model.id);
      if (modelDraft?.id === model.id) setModelDraft(null);
      setModelFeedback(null);
    } catch (error) {
      setModelFeedback({ tone: "error", message: String(error) });
    } finally {
      setBusy(false);
    }
  };

  const testModel = async (model: ModelDraft) => {
    if (!draft) return;
    setBusy(true);
    setModelFeedback({
      tone: "loading",
      message: model.modelType === "text"
        ? "正在发送不含会议内容的测试请求…"
        : "正在连接服务并检查接口…",
    });
    try {
      const result = await props.controller.testProviderModel(probeRequest(draft, model));
      if (result.models.length) setDiscovered(result.models);
      setModelFeedback({
        tone: result.level,
        message: [
          `${model.modelId || "模型"}：${result.message}`,
          result.device ? `设备：${result.device}` : null,
        ].filter(Boolean).join(" · "),
      });
    } catch (error) {
      setModelFeedback({ tone: "error", message: `连接失败：${String(error)}` });
    } finally {
      setBusy(false);
    }
  };

  const discoverModels = async () => {
    if (!draft || !modelDraft) return;
    setBusy(true);
    setModelFeedback({ tone: "loading", message: "正在从供应商读取模型列表…" });
    try {
      const next = await props.controller.discoverProviderModels(probeRequest(draft, modelDraft));
      setDiscovered(next);
      if (!modelDraft.modelId.trim() && next.length === 1) {
        setModelDraft({ ...modelDraft, modelId: next[0].id });
      }
      setModelFeedback(next.length
        ? { tone: "success", message: `已读取 ${next.length} 个模型，请从列表选择。` }
        : { tone: "warning", message: "供应商没有返回模型，仍可手工填写模型 ID。" });
    } catch (error) {
      setDiscovered([]);
      setModelFeedback({
        tone: "error",
        message: `无法获取模型列表：${String(error)}。仍可手工填写模型 ID。`,
      });
    } finally {
      setBusy(false);
    }
  };

  const featureLabels = (model: ProviderModel) => [
    model.id === settings.transcriptionModelId ? "默认转写模型" : null,
    model.id === settings.aiDocumentModelId ? "默认文档模型" : null,
    model.id === settings.recordingTitleModelId ? "标题模型" : null,
  ].filter((label): label is string => label !== null);

  const list = (
    <>
      {providers.map((provider) => (
        <button
          type="button"
          key={provider.id}
          className={provider.id === draft?.id ? "selected" : ""}
          aria-label={`${provider.name} ${providerKindLabel(provider.kind)}`}
          onClick={() => selectProvider(toProviderDraft(provider))}
        >
          <span>
            <strong>{provider.name}</strong>
            <small>{providerKindLabel(provider.kind)} · {provider.models.length} 个模型</small>
          </span>
          {!providerReady(provider) && <em className="warning">缺少 Key</em>}
        </button>
      ))}
      {draft?.id === null && (
        <button
          type="button"
          className="resource-draft selected"
          aria-label={`正在添加 ${draft.name.trim() || "未命名供应商"} ${providerKindLabel(draft.kind)}`}
        >
          <span>
            <strong>{draft.name.trim() || "未命名供应商"}</strong>
            <small>新建 · {providerKindLabel(draft.kind)}</small>
          </span>
          <em className="draft">填写中</em>
        </button>
      )}
    </>
  );

  const allowedTypes = draft ? allowedModelTypes(draft.kind) : [];

  const modelForm = draft && modelDraft && (
    <div className="provider-model-form" aria-label={modelDraft.id ? "编辑模型" : "添加模型"} role="group">
      <div className="provider-field-grid">
        {allowedTypes.length > 1 && (
          <label>
            <span>模型类型</span>
            <SelectControl
              value={modelDraft.modelType}
              disabled={Boolean(modelDraft.id)}
              onChange={(event) => {
                const modelType = event.target.value as ModelType;
                setModelDraft({ ...newModelDraft(draft.kind, modelType), id: modelDraft.id });
                setDiscovered([]);
              }}
            >
              {allowedTypes.map((type) => (
                <option key={type} value={type}>{modelTypeLabel(type)}模型</option>
              ))}
            </SelectControl>
          </label>
        )}
        <label className={allowedTypes.length > 1 ? "" : "wide"}>
          <span>模型 ID</span>
          <input
            value={modelDraft.modelId}
            readOnly={fixedModel(draft.kind, modelDraft.modelType)}
            placeholder={modelDraft.modelType === "text" ? "例如 qwen-plus" : undefined}
            onChange={(event) => setModelDraft({ ...modelDraft, modelId: event.target.value })}
          />
        </label>
        {discovered.length > 0 && !fixedModel(draft.kind, modelDraft.modelType) && (
          <label className="wide">
            <span>供应商返回的模型</span>
            <SelectControl
              aria-label="供应商返回的模型"
              value={discovered.some((model) => model.id === modelDraft.modelId) ? modelDraft.modelId : ""}
              onChange={(event) => setModelDraft({ ...modelDraft, modelId: event.target.value })}
            >
              <option value="">选择模型</option>
              {discovered.map((model) => <option key={model.id} value={model.id}>{model.id}</option>)}
            </SelectControl>
          </label>
        )}
        {modelDraft.modelType === "text" && (
          <>
            <label>
              <span>最大输入 tokens</span>
              <input
                type="number"
                min={1024}
                value={modelDraft.inputTokenBudget}
                onChange={(event) => setModelDraft({ ...modelDraft, inputTokenBudget: event.target.value })}
              />
            </label>
            <label>
              <span>最大输出 tokens</span>
              <input
                type="number"
                min={256}
                value={modelDraft.maxOutputTokens}
                onChange={(event) => setModelDraft({ ...modelDraft, maxOutputTokens: event.target.value })}
              />
            </label>
          </>
        )}
      </div>
      <div className="provider-model-form-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={() => void testModel(modelDraft)}>
          <Wifi size={14} /> 测试连接
        </button>
        {!fixedModel(draft.kind, modelDraft.modelType) && (
          <button type="button" className="button secondary" disabled={busy} onClick={() => void discoverModels()}>
            <RefreshCw size={14} /> 从供应商获取
          </button>
        )}
        <span>测试不会保存配置，也不会发送会议内容。</span>
        <div>
          <button type="button" className="button secondary" disabled={busy} onClick={() => setModelDraft(null)}>
            取消
          </button>
          <button
            type="button"
            className="button primary"
            disabled={busy || !modelDraft.modelId.trim() || !modelDirty}
            onClick={() => void saveModel()}
          >
            保存模型
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <ProviderManagerShell
      title="模型供应商"
      description="添加供应商和它提供的语音、文本模型；功能设置只需选择模型。"
      listTitle="供应商"
      count={providers.length + (draft?.id === null ? 1 : 0)}
      onAdd={addProvider}
      list={list}
      detail={draft ? (
        <div className="provider-detail-form">
          <header>
            <div>
              <h2>{draft.id ? draft.name : "添加供应商"}</h2>
              {draft.id && draft.id === settings.voiceprintProviderId && <span>声纹提取</span>}
            </div>
            {draft.id && (
              <button type="button" className="button danger-button" disabled={busy} onClick={() => void deleteProvider()}>
                <Trash2 size={14} /> 删除
              </button>
            )}
          </header>
          <fieldset disabled={busy}>
            <legend>连接配置</legend>
            <div className="provider-field-grid">
              <label>
                <span>名称</span>
                <input value={draft.name} onChange={(event) => changeDraft({ ...draft, name: event.target.value })} />
              </label>
              <label>
                <span>类型</span>
                <SelectControl
                  value={draft.kind}
                  disabled={Boolean(draft.id)}
                  onChange={(event) => changeKind(event.target.value as ModelProviderKind)}
                >
                  {PROVIDER_KINDS.map((kind) => (
                    <option key={kind} value={kind}>{providerKindLabel(kind)}</option>
                  ))}
                </SelectControl>
              </label>
              <label className="wide">
                <span>{endpointLabel(draft.kind)}</span>
                <input
                  type="url"
                  inputMode="url"
                  autoComplete="url"
                  value={draft.baseUrl}
                  placeholder={draft.kind === "dashScope"
                    ? "https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/api/v1"
                    : "https://example.com/v1"}
                  aria-describedby={draft.kind === "dashScope" ? "dashscope-base-url-help" : undefined}
                  onChange={(event) => changeDraft({ ...draft, baseUrl: event.target.value })}
                />
                {draft.kind === "dashScope" && (
                  <small id="dashscope-base-url-help" className="provider-field-hint">
                    支持 DashScope 共享域名或百炼业务空间专属域名，必须使用 HTTPS 并以 /api/v1 结尾。文本模型自动使用同一域名下的 /compatible-mode/v1。
                  </small>
                )}
              </label>
              <label className="wide">
                <span>API Key</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={draft.apiKey}
                  placeholder={apiKeyPlaceholder(draft.kind)}
                  onFocus={(event) => draft.apiKey === KEY_MASK && event.currentTarget.select()}
                  onChange={(event) => changeDraft({ ...draft, apiKey: event.target.value })}
                />
              </label>
            </div>
          </fieldset>
          {savedProvider && savedProvider.sharedKeyWith.length > 0 && (
            <InlineStatus tone="neutral">
              <AlertTriangle size={15} />
              <span>与 {savedProvider.sharedKeyWith.join("、")} 使用相同的 API Key，可以考虑合并为一个供应商。</span>
            </InlineStatus>
          )}
          {draft.kind === "dashScope" && (
            <InlineStatus tone="warning">
              <AlertTriangle size={15} />
              <span>语音转写会把完整录音上传至阿里云临时存储，约在 48 小时后清理；不支持 Nota 声纹分析。</span>
            </InlineStatus>
          )}
          {draft.kind === "openAi" && (
            <InlineStatus tone="warning">
              <AlertTriangle size={15} />
              <span>Responses API 会发送 store: false；这不代表零数据保留，请查看所选服务的数据控制说明。</span>
            </InlineStatus>
          )}
          <FeedbackStatus feedback={feedback} />
          <div className="provider-detail-actions inline">
            <span>
              {isNewProvider ? "新供应商尚未保存" : providerDirty ? "有未保存的更改" : "连接配置已保存"}
            </span>
            <div>
              {isNewProvider ? (
                <button type="button" className="button secondary" disabled={busy} onClick={cancelNewProvider}>
                  取消添加
                </button>
              ) : (
                <button
                  type="button"
                  className="button secondary"
                  disabled={!providerDirty || busy}
                  onClick={() => {
                    setDraft(baseline);
                    setFeedback(null);
                  }}
                >
                  取消更改
                </button>
              )}
              <button
                type="button"
                className="button primary"
                disabled={busy || (!isNewProvider && !providerDirty)}
                onClick={() => void saveProvider()}
              >
                {busy && feedback?.tone === "loading" && <LoaderCircle size={14} className="spinning" />} 保存供应商
              </button>
            </div>
          </div>

          <section className="provider-models" aria-label="模型">
            <header>
              <h3>模型</h3>
              {savedProvider && !modelDraft && (
                <button
                  type="button"
                  className="button secondary compact"
                  disabled={busy}
                  onClick={() => editModel(newModelDraft(savedProvider.kind))}
                >
                  <Plus size={14} /> 添加模型
                </button>
              )}
            </header>
            {!savedProvider ? (
              <p className="provider-models-empty">保存供应商后即可添加模型。</p>
            ) : savedProvider.models.length === 0 && !modelDraft ? (
              <p className="provider-models-empty">尚未添加模型。</p>
            ) : (
              <ul className="provider-model-list">
                {savedProvider.models.map((model) => {
                  const usedBy = featureLabels(model);
                  return (
                    <li key={model.id} className="provider-model-row">
                      <div>
                        <strong>{model.modelId}</strong>
                        <span className="provider-model-badge">{modelTypeLabel(model.modelType)}</span>
                        {usedBy.map((label) => (
                          <span key={label} className="provider-model-badge in-use">{label}</span>
                        ))}
                      </div>
                      <div>
                        <button
                          type="button"
                          className="button secondary compact"
                          disabled={busy}
                          aria-label={`测试 ${model.modelId}`}
                          onClick={() => void testModel(toModelDraft(model))}
                        >
                          <Wifi size={14} /> 测试
                        </button>
                        <button
                          type="button"
                          className="button secondary compact"
                          disabled={busy}
                          aria-label={`编辑 ${model.modelId}`}
                          onClick={() => editModel(toModelDraft(model))}
                        >
                          <Pencil size={14} /> 编辑
                        </button>
                        <button
                          type="button"
                          className="button secondary compact"
                          disabled={busy}
                          aria-label={`删除 ${model.modelId}`}
                          onClick={() => void deleteModel(model)}
                        >
                          <Trash2 size={14} /> 删除
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {modelForm}
            <FeedbackStatus feedback={modelFeedback} />
          </section>
        </div>
      ) : (
        <ResourceEmptyState
          title="尚未配置模型供应商"
          description="添加供应商和模型后，可以转写录音、生成 AI 文档。录音本身不需要任何供应商。"
          actionLabel="添加供应商"
          onAction={addProvider}
        />
      )}
    />
  );
}
