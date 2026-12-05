import { useMemo, useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AiTemplate,
  AppSettings,
  ModelProvider,
  ProviderModel,
} from "../../types";
import { SettingsWorkspace } from "./SettingsWorkspace";
import type { SettingsRoute } from "./types";
import { useSettingsController } from "./hooks/useSettingsController";

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  saveSettings: vi.fn(),
  setFeatureModel: vi.fn(),
  openMicrophoneSettings: vi.fn(),
  openLogDirectory: vi.fn(),
  listModelProviders: vi.fn(),
  saveModelProvider: vi.fn(),
  deleteModelProvider: vi.fn(),
  saveProviderModel: vi.fn(),
  deleteProviderModel: vi.fn(),
  testProviderModel: vi.fn(),
  discoverProviderModels: vi.fn(),
  getSettings: vi.fn(),
  listAiTemplates: vi.fn(),
  saveAiTemplate: vi.fn(),
  cloneAiTemplate: vi.fn(),
  archiveAiTemplate: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: mocks.open }));
vi.mock("../../api", () => ({
  api: {
    saveSettings: mocks.saveSettings,
    setFeatureModel: mocks.setFeatureModel,
    openMicrophoneSettings: mocks.openMicrophoneSettings,
    openLogDirectory: mocks.openLogDirectory,
    listModelProviders: mocks.listModelProviders,
    saveModelProvider: mocks.saveModelProvider,
    deleteModelProvider: mocks.deleteModelProvider,
    saveProviderModel: mocks.saveProviderModel,
    deleteProviderModel: mocks.deleteProviderModel,
    testProviderModel: mocks.testProviderModel,
    discoverProviderModels: mocks.discoverProviderModels,
    getSettings: mocks.getSettings,
    listAiTemplates: mocks.listAiTemplates,
    saveAiTemplate: mocks.saveAiTemplate,
    cloneAiTemplate: mocks.cloneAiTemplate,
    archiveAiTemplate: mocks.archiveAiTemplate,
  },
}));

const settings: AppSettings = {
  outputDirectory: "C:\\Recordings",
  aiDocumentsDirectory: "C:\\AI Documents",
  aecMode: "auto",
  microphoneEnabled: true,
  firstRunComplete: true,
  shortcutsEnabled: true,
  toggleShortcut: "Ctrl+Alt+F9",
  stopShortcut: "Ctrl+Alt+F10",
  transcriptionModelId: "lan-model",
  voiceprintProviderId: null,
  autoTranscribe: false,
  aiDocumentModelId: "openai-model",
  hiddenCaptureExecutables: [],
};

const timestamp = "2026-08-01T00:00:00Z";

const model = (
  id: string,
  providerId: string,
  modelType: ProviderModel["modelType"],
  modelId: string,
): ProviderModel => ({
  id,
  providerId,
  modelType,
  modelId,
  inputTokenBudget: modelType === "text" ? 32768 : null,
  maxOutputTokens: modelType === "text" ? 4096 : null,
  createdAt: timestamp,
  updatedAt: timestamp,
});

const lanProvider: ModelProvider = {
  id: "lan",
  name: "LAN FunASR",
  kind: "funAsr",
  baseUrl: "http://192.168.1.20:8000/v1",
  hasApiKey: true,
  sharedKeyWith: [],
  models: [model("lan-model", "lan", "speech", "sensevoice")],
  createdAt: timestamp,
  updatedAt: timestamp,
};

const openAiProvider: ModelProvider = {
  id: "openai",
  name: "OpenAI",
  kind: "openAi",
  baseUrl: "https://api.openai.com/v1",
  hasApiKey: true,
  sharedKeyWith: [],
  models: [model("openai-model", "openai", "text", "gpt-5-mini")],
  createdAt: timestamp,
  updatedAt: timestamp,
};

const builtinTemplate: AiTemplate = {
  id: "builtin-summary",
  name: "会议纪要",
  description: "生成结构化会议纪要",
  builtinKey: "summary",
  taskInstructions: "总结会议内容。",
  outputRequirements: "使用 Markdown 输出。",
  requiresSpeakerLabels: false,
  revision: 1,
  archived: false,
  createdAt: "2026-08-01T00:00:00Z",
  updatedAt: "2026-08-01T00:00:00Z",
};

const customTemplate: AiTemplate = {
  ...builtinTemplate,
  id: "custom-summary",
  name: "产品复盘",
  description: "提炼产品决策与行动项",
  builtinKey: null,
  taskInstructions: "整理产品讨论。",
  revision: 2,
};

interface HarnessProps {
  initialRoute?: SettingsRoute;
  initialSettings?: AppSettings;
  providers?: ModelProvider[];
  onFirstRunComplete?: () => void;
  onError?: (error: unknown) => void;
}

function Harness(props: HarnessProps) {
  const [route, setRoute] = useState<SettingsRoute>(props.initialRoute ?? "recording");
  const [currentSettings, setCurrentSettings] = useState(props.initialSettings ?? settings);
  const [modelProviders, setModelProviders] = useState(
    props.providers ?? [lanProvider, openAiProvider],
  );
  const actions = useMemo(() => ({
    onSettingsChange: setCurrentSettings,
    onModelProvidersChange: setModelProviders,
    onFirstRunComplete: props.onFirstRunComplete ?? vi.fn(),
    onEditorDirtyChange: vi.fn(),
    onToast: vi.fn(),
    onError: props.onError ?? vi.fn(),
  }), [props.onError, props.onFirstRunComplete]);

  const settingsModel = {
    settings: currentSettings,
    modelProviders,
    microphoneCount: 1,
    appVersion: "0.8.0",
    recordingActive: false,
    captureTargets: [],
  };
  const controller = useSettingsController(settingsModel, actions);
  return (
    <SettingsWorkspace
      controller={controller}
      route={route}
      onRouteChange={setRoute}
      model={settingsModel}
      actions={actions}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.saveSettings.mockResolvedValue(undefined);
  mocks.openMicrophoneSettings.mockResolvedValue(undefined);
  mocks.openLogDirectory.mockResolvedValue(undefined);
  mocks.setFeatureModel.mockImplementation(async (feature: string, modelRef: string | null) => (
    feature === "transcription"
      ? { ...settings, transcriptionModelId: modelRef, autoTranscribe: modelRef ? settings.autoTranscribe : false }
      : feature === "aiDocument"
        ? { ...settings, aiDocumentModelId: modelRef }
        : { ...settings, recordingTitleModelId: modelRef, autoTitle: modelRef ? settings.autoTitle : false }
  ));
  mocks.getSettings.mockResolvedValue(settings);
  mocks.listModelProviders.mockResolvedValue([lanProvider, openAiProvider]);
  mocks.testProviderModel.mockResolvedValue({
    reachable: true,
    level: "success",
    message: "服务可用",
    models: [],
    device: "cpu",
  });
  mocks.discoverProviderModels.mockResolvedValue([]);
  mocks.listAiTemplates.mockResolvedValue([builtinTemplate]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SettingsWorkspace navigation and preferences", () => {
  it("adds normalized hidden names and restores them through ordinary settings", async () => {
    render(<Harness />);
    const input = screen.getByRole("combobox", { name: "进程文件名" });
    fireEvent.change(input, { target: { value: "  CHROME.EXE  " } });
    fireEvent.click(screen.getByRole("button", { name: "添加到隐藏名单" }));
    const restore = await screen.findByRole("button", { name: "恢复显示 chrome.exe" });
    await waitFor(() => expect(restore).toBeEnabled());
    expect(mocks.saveSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ hiddenCaptureExecutables: ["chrome.exe"] }),
    );
    expect(input).toHaveValue("");
    fireEvent.click(restore);
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ hiddenCaptureExecutables: [] }),
    ));
    expect(screen.queryByRole("button", { name: "恢复显示 chrome.exe" })).not.toBeInTheDocument();
  });

  it("rejects paths, wildcards, and duplicate hidden names before saving", async () => {
    render(<Harness initialSettings={{ ...settings, hiddenCaptureExecutables: ["chrome.exe"] }} />);
    const input = screen.getByRole("combobox", { name: "进程文件名" });
    for (const name of ["C:\\chrome.exe", "*.exe", "CHROME.EXE"]) {
      fireEvent.change(input, { target: { value: name } });
      fireEvent.click(screen.getByRole("button", { name: "添加到隐藏名单" }));
      expect(await screen.findByRole("alert")).toBeInTheDocument();
    }
    expect(mocks.saveSettings).not.toHaveBeenCalled();
    expect(input).toHaveValue("CHROME.EXE");
  });

  it("preserves a hidden-name draft and rolls back the list when saving fails", async () => {
    mocks.saveSettings.mockRejectedValueOnce(new Error("disk full"));
    render(<Harness />);
    const input = screen.getByRole("combobox", { name: "进程文件名" });
    fireEvent.change(input, { target: { value: "chrome.exe" } });
    fireEvent.click(screen.getByRole("button", { name: "添加到隐藏名单" }));
    await waitFor(() => expect(input).toBeEnabled());
    expect(input).toHaveValue("chrome.exe");
    expect(screen.queryByRole("button", { name: "恢复显示 chrome.exe" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("alert").some((alert) => alert.textContent?.includes("disk full"))).toBe(true);
  });

  it("shows one category at a time and opens model providers as their own category", async () => {
    render(<Harness />);
    expect(screen.getByRole("heading", { name: "录音与保存" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "语音转写" }));
    expect(screen.getByRole("heading", { name: "语音转写" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /管理模型供应商/ }));
    expect(screen.getByRole("heading", { name: "模型供应商" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "模型供应商" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("button", { name: "返回" })).not.toBeInTheDocument();
  });

  it("auto-saves ordinary preferences without completing first run", async () => {
    render(<Harness initialSettings={{ ...settings, firstRunComplete: false }} />);
    fireEvent.change(screen.getByRole("combobox", { name: "回声消除" }), {
      target: { value: "off" },
    });
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenCalledWith(
      expect.objectContaining({ aecMode: "off", firstRunComplete: false }),
    ));
    expect(screen.queryByRole("button", { name: "保存设置" })).not.toBeInTheDocument();
  });

  it("rolls back an optimistic preference when persistence fails", async () => {
    const onError = vi.fn();
    mocks.saveSettings.mockRejectedValueOnce(new Error("disk full"));
    render(<Harness onError={onError} />);
    fireEvent.change(screen.getByRole("combobox", { name: "回声消除" }), {
      target: { value: "off" },
    });
    await waitFor(() => expect(screen.getByRole("combobox", { name: "回声消除" })).toHaveValue("auto"));
    expect(onError).toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("disk full");
  });

  it("serializes writes and coalesces pending ordinary-setting snapshots", async () => {
    let finishFirst!: () => void;
    mocks.saveSettings.mockImplementationOnce(() => new Promise<void>((resolve) => {
      finishFirst = resolve;
    }));
    render(<Harness />);
    const aec = screen.getByRole("combobox", { name: "回声消除" });
    fireEvent.change(aec, { target: { value: "on" } });
    fireEvent.change(aec, { target: { value: "off" } });
    fireEvent.change(aec, { target: { value: "auto" } });
    expect(mocks.saveSettings).toHaveBeenCalledTimes(1);
    finishFirst();
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenCalledTimes(2));
    expect(mocks.saveSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ aecMode: "auto" }),
    );
  });

  it("does not save when directory selection is cancelled", async () => {
    mocks.open.mockResolvedValueOnce(null);
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "更改" }));
    await waitFor(() => expect(mocks.open).toHaveBeenCalled());
    expect(mocks.saveSettings).not.toHaveBeenCalled();
  });

  it("selects feature models from grouped lists of the right type", async () => {
    render(<Harness initialRoute="transcription" />);
    const selector = screen.getByRole("combobox", { name: "默认转写模型" });
    expect(selector.parentElement).toHaveClass("select-wrap", "settings-select");
    expect(Array.from((selector as HTMLSelectElement).options, (option) => option.textContent))
      .toEqual(["未选择", "LAN FunASR / sensevoice"]);
    fireEvent.change(selector, { target: { value: "" } });
    await waitFor(() => expect(mocks.setFeatureModel).toHaveBeenCalledWith("transcription", null));

    fireEvent.click(screen.getByRole("button", { name: "AI 文档" }));
    const documentModel = screen.getByRole("combobox", { name: "默认文档模型" });
    expect(Array.from((documentModel as HTMLSelectElement).options, (option) => option.textContent))
      .toEqual(["未选择", "OpenAI / gpt-5-mini"]);
  });

  it("selects a title model and keeps automatic titles off until one is chosen", async () => {
    render(<Harness initialRoute="transcription" />);
    const autoTitle = screen.getByRole("checkbox", { name: "转写完成后自动生成标题" });
    expect(autoTitle).toBeDisabled();
    const titleModel = screen.getByRole("combobox", { name: "标题模型" });
    expect(Array.from((titleModel as HTMLSelectElement).options, (option) => option.textContent))
      .toEqual(["未选择", "OpenAI / gpt-5-mini"]);
    fireEvent.change(titleModel, { target: { value: "openai-model" } });
    await waitFor(() => expect(mocks.setFeatureModel).toHaveBeenCalledWith("recordingTitle", "openai-model"));
    await waitFor(() => expect(autoTitle).toBeEnabled());
    fireEvent.click(autoTitle);
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenCalledWith(
      expect.objectContaining({ autoTitle: true, recordingTitleModelId: "openai-model" }),
    ));
  });

  it("disables text models whose provider is missing a required key", () => {
    render(<Harness
      initialRoute="aiDocuments"
      providers={[lanProvider, { ...openAiProvider, hasApiKey: false }]}
    />);
    const option = screen.getByRole("option", { name: "OpenAI / gpt-5-mini（缺少 API Key）" });
    expect(option).toBeDisabled();
  });
});

describe("Settings resource managers", () => {
  it("keeps stored keys masked and tests a model against the unsaved provider draft", async () => {
    render(<Harness initialRoute="modelProviders" />);
    expect(screen.getByRole("heading", { name: "LAN FunASR" })).toBeInTheDocument();
    const key = screen.getByLabelText("API Key");
    expect(key).toHaveAttribute("type", "password");
    expect(key).toHaveValue("••••••••");
    expect(screen.getByText("默认转写模型")).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue(lanProvider.baseUrl), {
      target: { value: "http://draft-host:9000/v1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "测试 sensevoice" }));
    await waitFor(() => expect(mocks.testProviderModel).toHaveBeenCalledWith(expect.objectContaining({
      provider: expect.objectContaining({
        id: "lan",
        baseUrl: "http://draft-host:9000/v1",
        apiKey: { kind: "keep" },
      }),
      modelType: "speech",
      modelId: "sensevoice",
    })));
    expect(await screen.findByText(/sensevoice：服务可用 · 设备：cpu/)).toBeInTheDocument();
  });

  it("adds a DashScope provider and then a speech and a text model with one key", async () => {
    const saved: ModelProvider = {
      id: "dashscope",
      name: "阿里云百炼",
      kind: "dashScope",
      baseUrl: "https://llm-example.cn-beijing.maas.aliyuncs.com/api/v1",
      hasApiKey: true,
      sharedKeyWith: [],
      models: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const speech = model("dashscope-speech", "dashscope", "speech", "qwen-audio-3.0-asr-flash-filetrans");
    mocks.saveModelProvider.mockResolvedValue(saved);
    mocks.saveProviderModel.mockResolvedValue(speech);
    mocks.listModelProviders
      .mockResolvedValueOnce([lanProvider, openAiProvider, saved])
      .mockResolvedValue([lanProvider, openAiProvider, { ...saved, models: [speech] }]);
    render(<Harness initialRoute="modelProviders" />);

    fireEvent.click(screen.getByRole("button", { name: "添加" }));
    expect(screen.getByRole("button", { name: "正在添加 阿里云百炼 阿里云百炼" })).toHaveClass("resource-draft", "selected");
    expect(screen.getByText("保存供应商后即可添加模型。")).toBeInTheDocument();
    const baseUrl = screen.getByDisplayValue("https://dashscope.aliyuncs.com/api/v1");
    expect(baseUrl).toHaveAttribute("aria-describedby", "dashscope-base-url-help");
    fireEvent.change(baseUrl, { target: { value: saved.baseUrl } });
    fireEvent.change(screen.getByLabelText("API Key"), { target: { value: "secret" } });
    expect(screen.getByText(/百炼业务空间专属域名/)).toBeInTheDocument();
    expect(screen.getByText(/约在 48 小时后清理/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /保存供应商/ }));
    await waitFor(() => expect(mocks.saveModelProvider).toHaveBeenCalledWith(expect.objectContaining({
      id: null,
      kind: "dashScope",
      baseUrl: saved.baseUrl,
      apiKey: { kind: "replace", value: "secret" },
    })));

    const form = await screen.findByRole("group", { name: "添加模型" });
    expect(screen.getByLabelText("模型 ID")).toHaveValue("qwen-audio-3.0-asr-flash-filetrans");
    expect(screen.getByLabelText("模型 ID")).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: /从供应商获取/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("模型类型"), { target: { value: "text" } });
    expect(screen.getByLabelText("模型 ID")).toHaveValue("");
    expect(screen.getByLabelText("最大输入 tokens")).toHaveValue(32768);
    expect(screen.getByRole("button", { name: /从供应商获取/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("模型类型"), { target: { value: "speech" } });
    fireEvent.click(screen.getByRole("button", { name: "保存模型" }));
    await waitFor(() => expect(mocks.saveProviderModel).toHaveBeenCalledWith({
      id: null,
      providerId: "dashscope",
      modelType: "speech",
      modelId: "qwen-audio-3.0-asr-flash-filetrans",
      inputTokenBudget: null,
      maxOutputTokens: null,
    }));
    await waitFor(() => expect(form).not.toBeInTheDocument());
    expect(await screen.findByText("qwen-audio-3.0-asr-flash-filetrans")).toBeInTheDocument();
    expect(mocks.setFeatureModel).not.toHaveBeenCalled();
  });

  it("appends a new provider draft and cancels it back to the previous provider", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<Harness initialRoute="modelProviders" />);
    fireEvent.click(screen.getByRole("button", { name: "OpenAI OpenAI" }));
    fireEvent.click(screen.getByRole("button", { name: "添加" }));

    const entries = screen.getByText("供应商").closest(".settings-resource-pane")!
      .querySelectorAll(".settings-resource-list > button");
    expect(Array.from(entries, (entry) => entry.getAttribute("aria-label"))).toEqual([
      "LAN FunASR Nota ASR Server",
      "OpenAI OpenAI",
      "正在添加 阿里云百炼 阿里云百炼",
    ]);
    expect(screen.getByText("新供应商尚未保存")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /保存供应商/ })).toBeEnabled();

    // Trying another type is not an edit, so cancelling needs no confirmation.
    fireEvent.change(screen.getByLabelText("类型"), { target: { value: "openAiCompatible" } });
    fireEvent.click(screen.getByRole("button", { name: "取消添加" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "OpenAI" })).toBeInTheDocument();
    expect(screen.queryByText("填写中")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "添加" }));
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "试用服务" } });
    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "取消添加" }));
    expect(confirm).toHaveBeenCalledWith("新供应商尚未保存。放弃添加吗？");
    expect(screen.getByLabelText("名称")).toHaveValue("试用服务");
    fireEvent.click(screen.getByRole("button", { name: "取消添加" }));
    expect(screen.getByRole("heading", { name: "OpenAI" })).toBeInTheDocument();
    expect(mocks.saveModelProvider).not.toHaveBeenCalled();
  });

  it("returns to the empty state when the only draft is cancelled", () => {
    render(<Harness initialRoute="modelProviders" providers={[]} />);
    fireEvent.click(screen.getByRole("button", { name: /添加供应商/ }));
    fireEvent.click(screen.getByRole("button", { name: "取消添加" }));
    expect(screen.getByText("尚未配置模型供应商")).toBeInTheDocument();
  });

  it("selects the first ready model for an empty feature setting", async () => {
    const text = model("openai-model-2", "openai", "text", "gpt-5.1");
    mocks.saveProviderModel.mockResolvedValue(text);
    mocks.getSettings.mockResolvedValue({ ...settings, aiDocumentModelId: null });
    render(<Harness
      initialRoute="modelProviders"
      initialSettings={{ ...settings, aiDocumentModelId: null }}
    />);
    fireEvent.click(screen.getByRole("button", { name: "OpenAI OpenAI" }));
    fireEvent.click(screen.getByRole("button", { name: /添加模型/ }));
    fireEvent.change(screen.getByLabelText("模型 ID"), { target: { value: "gpt-5.1" } });
    fireEvent.click(screen.getByRole("button", { name: "保存模型" }));
    await waitFor(() => expect(mocks.setFeatureModel).toHaveBeenCalledWith("aiDocument", "openai-model-2"));
  });

  it("shows readiness, shared keys, and deletion errors from Rust", async () => {
    mocks.deleteProviderModel.mockRejectedValue(new Error("模型“sensevoice”正在被语音转写使用"));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<Harness
      initialRoute="modelProviders"
      providers={[
        { ...lanProvider, sharedKeyWith: ["OpenAI"] },
        { ...openAiProvider, hasApiKey: false },
      ]}
    />);
    expect(screen.getByText("缺少 Key")).toBeInTheDocument();
    expect(screen.getByText(/与 OpenAI 使用相同的 API Key/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "删除 sensevoice" }));
    expect(await screen.findByText(/正在被语音转写使用/)).toBeInTheDocument();
  });

  it("loads built-in templates as read-only resources", async () => {
    render(<Harness initialRoute="aiTemplates" />);
    expect(await screen.findByRole("heading", { name: "会议纪要" })).toBeInTheDocument();
    expect(screen.getByText("内置模板不能直接修改")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /复制为自定义模板/ })).toBeEnabled();
  });

  it("shows template loading failures and offers a retry", async () => {
    mocks.listAiTemplates.mockRejectedValueOnce(new Error("数据库暂时不可用"));
    render(<Harness initialRoute="aiTemplates" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("数据库暂时不可用");
    expect(screen.getByRole("button", { name: "重试" })).toBeEnabled();
  });

  it("copies a built-in template into an editable custom resource", async () => {
    vi.spyOn(window, "prompt").mockReturnValue("产品复盘");
    mocks.cloneAiTemplate.mockResolvedValue(customTemplate);
    mocks.listAiTemplates
      .mockResolvedValueOnce([builtinTemplate])
      .mockResolvedValueOnce([builtinTemplate, customTemplate]);
    render(<Harness initialRoute="aiTemplates" />);
    fireEvent.click(await screen.findByRole("button", { name: /复制为自定义模板/ }));
    await waitFor(() => expect(mocks.cloneAiTemplate).toHaveBeenCalledWith(
      builtinTemplate.id,
      "产品复盘",
    ));
    expect(await screen.findByRole("heading", { name: "产品复盘" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /保存模板/ })).toBeDisabled();
  });

  it("saves a custom template and refreshes its revision", async () => {
    const revised = { ...customTemplate, taskInstructions: "整理产品决策。", revision: 3 };
    mocks.listAiTemplates
      .mockResolvedValueOnce([customTemplate])
      .mockResolvedValueOnce([revised]);
    mocks.saveAiTemplate.mockResolvedValue(revised);
    render(<Harness initialRoute="aiTemplates" />);
    const instructions = await screen.findByLabelText("任务指令");
    fireEvent.change(instructions, { target: { value: "整理产品决策。" } });
    fireEvent.click(screen.getByRole("button", { name: /保存模板/ }));
    await waitFor(() => expect(mocks.saveAiTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ id: customTemplate.id, taskInstructions: "整理产品决策。" }),
    ));
    expect(await screen.findByText("r3")).toBeInTheDocument();
  });

  it("archives custom templates and guards dirty category navigation", async () => {
    mocks.listAiTemplates.mockResolvedValue([customTemplate]);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<Harness initialRoute="aiTemplates" />);
    const name = await screen.findByLabelText("模板名称");
    fireEvent.change(name, { target: { value: "尚未保存的模板" } });
    fireEvent.click(screen.getByRole("button", { name: "关于" }));
    expect(confirm).toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "AI 文档 / 模板管理" })).toBeInTheDocument();
    expect(name).toHaveValue("尚未保存的模板");

    confirm.mockReturnValue(true);
    mocks.archiveAiTemplate.mockResolvedValue(undefined);
    mocks.listAiTemplates.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: /归档/ }));
    await waitFor(() => expect(mocks.archiveAiTemplate).toHaveBeenCalledWith(customTemplate.id));
  });
});

describe("Settings setup and utilities", () => {
  it("keeps first run non-blocking and only completes it from the setup actions", async () => {
    const complete = vi.fn();
    render(<Harness
      initialRoute="setup"
      initialSettings={{ ...settings, firstRunComplete: false }}
      onFirstRunComplete={complete}
    />);
    expect(screen.getByRole("heading", { name: "开始使用 Nota" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "稍后设置" }));
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenCalledWith(
      expect.objectContaining({ firstRunComplete: true }),
    ));
    expect(complete).toHaveBeenCalled();
  });

  it("opens model providers from the first-run checklist", async () => {
    render(<Harness
      initialRoute="setup"
      initialSettings={{ ...settings, firstRunComplete: false }}
    />);
    expect(screen.getByText("已配置 1 个语音模型")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "管理模型供应商" }));
    expect(screen.getByRole("heading", { name: "模型供应商" })).toBeInTheDocument();
  });

  it("commits shortcut drafts on blur and keeps a registration error inline", async () => {
    mocks.saveSettings.mockRejectedValueOnce(new Error("快捷键冲突"));
    render(<Harness initialRoute="shortcuts" />);
    const input = screen.getByRole("textbox", { name: "开始暂停快捷键" });
    fireEvent.change(input, { target: { value: "Ctrl+Alt+X" } });
    fireEvent.blur(input);
    expect((await screen.findAllByRole("alert")).some((alert) => alert.textContent?.includes("快捷键冲突"))).toBe(true);
    expect(input).toHaveValue("Ctrl+Alt+X");
  });

  it("trims and commits the shortcut pair when Enter moves focus", async () => {
    render(<Harness initialRoute="shortcuts" />);
    const input = screen.getByRole("textbox", { name: "开始暂停快捷键" });
    fireEvent.change(input, { target: { value: "  Ctrl+Alt+X  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        toggleShortcut: "Ctrl+Alt+X",
        stopShortcut: "Ctrl+Alt+F10",
      }),
    ));
  });

  it("opens the local diagnostic directory without saving settings", async () => {
    render(<Harness initialRoute="diagnostics" />);
    fireEvent.click(screen.getByRole("button", { name: "打开日志目录" }));
    await waitFor(() => expect(mocks.openLogDirectory).toHaveBeenCalled());
    expect(mocks.saveSettings).not.toHaveBeenCalled();
  });
});
