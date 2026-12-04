import type {
  LlmProviderKind,
  ModelProvider,
  ModelProviderKind,
  ModelType,
  ProviderModel,
} from "./types";

export const OPENAI_API_ROOT = "https://api.openai.com/v1";
export const DASHSCOPE_API_ROOT = "https://dashscope.aliyuncs.com/api/v1";
export const DASHSCOPE_SPEECH_MODEL = "qwen-audio-3.0-asr-flash-filetrans";
export const DEFAULT_INPUT_TOKEN_BUDGET = 32_768;
export const DEFAULT_MAX_OUTPUT_TOKENS = 4_096;

export const PROVIDER_KINDS: ModelProviderKind[] = [
  "dashScope",
  "openAi",
  "openAiCompatible",
  "funAsr",
];

export const providerKindLabel = (kind: ModelProviderKind) => {
  switch (kind) {
    case "dashScope":
      return "阿里云百炼";
    case "openAi":
      return "OpenAI";
    case "openAiCompatible":
      return "OpenAI 兼容";
    case "funAsr":
      return "Nota ASR Server";
  }
};

export const modelTypeLabel = (type: ModelType) => (type === "speech" ? "语音" : "文本");

/** Model types each provider type may own. */
export const allowedModelTypes = (kind: ModelProviderKind): ModelType[] => {
  switch (kind) {
    case "dashScope":
    case "openAiCompatible":
      return ["speech", "text"];
    case "openAi":
      return ["text"];
    case "funAsr":
      return ["speech"];
  }
};

/** The wire protocol a text model of this provider type uses. */
export const textApiKind = (kind: ModelProviderKind): LlmProviderKind =>
  kind === "openAi" ? "openAi" : "openAiCompatible";

export const isOfficialOpenAiUrl = (kind: LlmProviderKind | ModelProviderKind, baseUrl: string) => {
  if (kind !== "openAi") return false;
  try {
    return new URL(baseUrl || OPENAI_API_ROOT).hostname.toLowerCase() === "api.openai.com";
  } catch {
    return false;
  }
};

/** Whether a provider has the endpoint and key its type requires. */
export const providerReady = (
  provider: Pick<ModelProvider, "kind" | "baseUrl" | "hasApiKey">,
) => {
  switch (provider.kind) {
    case "dashScope":
      return provider.hasApiKey;
    case "openAi":
      return !isOfficialOpenAiUrl(provider.kind, provider.baseUrl) || provider.hasApiKey;
    case "openAiCompatible":
    case "funAsr":
      return Boolean(provider.baseUrl.trim());
  }
};

export interface ResolvedModel {
  provider: ModelProvider;
  model: ProviderModel;
}

export const findModel = (
  providers: ModelProvider[],
  modelRef: string | null | undefined,
): ResolvedModel | null => {
  if (!modelRef) return null;
  for (const provider of providers) {
    const model = provider.models.find((candidate) => candidate.id === modelRef);
    if (model) return { provider, model };
  }
  return null;
};

export const modelsOfType = (providers: ModelProvider[], type: ModelType): ResolvedModel[] =>
  providers.flatMap((provider) => provider.models
    .filter((model) => model.modelType === type)
    .map((model) => ({ provider, model })));

export const modelLabel = (resolved: ResolvedModel) =>
  `${resolved.provider.name} / ${resolved.model.modelId}`;
