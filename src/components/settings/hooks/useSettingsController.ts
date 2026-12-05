import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../../../api";
import { providerReady } from "../../../modelProviders";
import { normalizeCaptureExecutable } from "../../../captureTargets";
import type {
  AiTemplate,
  AppSettings,
  FeatureModel,
  ProviderModelProbeRequest,
  SaveAiTemplateRequest,
  SaveModelProviderRequest,
  SaveProviderModelRequest,
} from "../../../types";
import type { SettingsActions, SettingsModel } from "../types";

interface SettingsMutation {
  apply: (current: AppSettings) => AppSettings;
  persist: (next: AppSettings) => Promise<AppSettings>;
  coalesceKey?: "settings";
  waiters: Array<{
    resolve: () => void;
    reject: (error: unknown) => void;
  }>;
}

export function useSettingsController(model: SettingsModel, actions: SettingsActions) {
  const confirmedRef = useRef(model.settings);
  const queueRef = useRef<SettingsMutation[]>([]);
  const drainingRef = useRef(false);
  const modelRef = useRef(model);
  const actionsRef = useRef(actions);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [preferenceError, setPreferenceError] = useState<string | null>(null);

  modelRef.current = model;
  actionsRef.current = actions;

  useEffect(() => {
    if (!drainingRef.current && queueRef.current.length === 0) {
      confirmedRef.current = model.settings;
    }
  }, [model.settings]);

  const projectedSettings = useCallback(() =>
    queueRef.current.reduce(
      (current, mutation) => mutation.apply(current),
      confirmedRef.current,
    ), []);

  const drain = useCallback(async () => {
    if (drainingRef.current) return;
    drainingRef.current = true;
    setSavingPreferences(true);
    setPreferenceError(null);

    while (queueRef.current.length > 0) {
      const mutation = queueRef.current[0];
      const next = mutation.apply(confirmedRef.current);
      try {
        confirmedRef.current = await mutation.persist(next);
        queueRef.current.shift();
        setPreferenceError(null);
        mutation.waiters.forEach(({ resolve }) => resolve());
      } catch (error) {
        queueRef.current.shift();
        mutation.waiters.forEach(({ reject }) => reject(error));
        const message = String(error);
        setPreferenceError(message);
        actionsRef.current.onError(error);
      }
      actionsRef.current.onSettingsChange(projectedSettings());
    }

    drainingRef.current = false;
    setSavingPreferences(false);
  }, [projectedSettings]);

  const enqueue = useCallback((
    apply: SettingsMutation["apply"],
    persist: SettingsMutation["persist"],
    coalesceKey?: SettingsMutation["coalesceKey"],
  ) => {
    const result = new Promise<void>((resolve, reject) => {
      const pendingStart = drainingRef.current ? 1 : 0;
      const pending = queueRef.current.at(-1);
      if (
        coalesceKey
        && pending
        && queueRef.current.length > pendingStart
        && pending.coalesceKey === coalesceKey
      ) {
        const previousApply = pending.apply;
        pending.apply = (current) => apply(previousApply(current));
        pending.persist = persist;
        pending.waiters.push({ resolve, reject });
      } else {
        queueRef.current.push({ apply, persist, coalesceKey, waiters: [{ resolve, reject }] });
      }
    });
    actionsRef.current.onSettingsChange(projectedSettings());
    void drain();
    return result;
  }, [drain, projectedSettings]);

  const savePatch = useCallback((patch: Partial<AppSettings>) =>
    enqueue(
      (current) => ({ ...current, ...patch }),
      async (next) => {
        await api.saveSettings(next);
        return next;
      },
      "settings",
    ), [enqueue]);

  const setFeatureModel = useCallback((feature: FeatureModel, modelRef: string | null) =>
    enqueue(
      (current) => {
        switch (feature) {
          case "transcription":
            return {
              ...current,
              transcriptionModelId: modelRef,
              autoTranscribe: modelRef ? current.autoTranscribe : false,
            };
          case "aiDocument":
            return { ...current, aiDocumentModelId: modelRef };
          case "recordingTitle":
            return {
              ...current,
              recordingTitleModelId: modelRef,
              autoTitle: modelRef ? current.autoTitle : false,
            };
        }
      },
      () => api.setFeatureModel(feature, modelRef),
    ), [enqueue]);

  const setCaptureTargetHidden = useCallback((executable: string, hidden: boolean) => {
    const name = normalizeCaptureExecutable(executable);
    return enqueue(
      (current) => ({
        ...current,
        hiddenCaptureExecutables: hidden
          ? [...new Set([...current.hiddenCaptureExecutables, name])].sort()
          : current.hiddenCaptureExecutables.filter((candidate) => candidate !== name),
      }),
      async (next) => {
        await api.saveSettings(next);
        return next;
      },
      "settings",
    );
  }, [enqueue]);

  const chooseDirectory = useCallback(async (
    setting: "outputDirectory" | "aiDocumentsDirectory",
  ) => {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected !== "string") return false;
    await savePatch({ [setting]: selected });
    return true;
  }, [savePatch]);

  const refreshProviders = useCallback(async () => {
    const [settings, providers] = await Promise.all([
      api.getSettings(),
      api.listModelProviders(),
    ]);
    confirmedRef.current = settings;
    actionsRef.current.onSettingsChange(settings);
    actionsRef.current.onModelProvidersChange(providers);
    return { settings, providers };
  }, []);

  const saveModelProvider = useCallback(async (request: SaveModelProviderRequest) => {
    const saved = await api.saveModelProvider(request);
    await refreshProviders();
    return saved;
  }, [refreshProviders]);

  const deleteModelProvider = useCallback(async (id: string) => {
    await api.deleteModelProvider(id);
    await refreshProviders();
  }, [refreshProviders]);

  /** Saves a model and selects it for its feature when none is selected. */
  const saveProviderModel = useCallback(async (request: SaveProviderModelRequest) => {
    const saved = await api.saveProviderModel(request);
    const state = await refreshProviders();
    const provider = state.providers.find((item) => item.id === saved.providerId);
    const feature: FeatureModel = saved.modelType === "speech" ? "transcription" : "aiDocument";
    const current = feature === "transcription"
      ? state.settings.transcriptionModelId
      : state.settings.aiDocumentModelId;
    if (!current && provider && providerReady(provider)) {
      const settings = await api.setFeatureModel(feature, saved.id);
      confirmedRef.current = settings;
      actionsRef.current.onSettingsChange(settings);
    }
    return saved;
  }, [refreshProviders]);

  const deleteProviderModel = useCallback(async (id: string) => {
    await api.deleteProviderModel(id);
    await refreshProviders();
  }, [refreshProviders]);

  const completeFirstRun = useCallback(async (skipped: boolean) => {
    await savePatch({ firstRunComplete: true });
    actionsRef.current.onToast(
      skipped ? "info" : "success",
      skipped ? "已跳过首次设置，可以随时从侧边栏返回。" : "首次设置已完成",
    );
    actionsRef.current.onFirstRunComplete();
  }, [savePatch]);

  return useMemo(() => ({
    savingPreferences,
    preferenceError,
    savePatch,
    setCaptureTargetHidden,
    setFeatureModel,
    chooseOutputDirectory: () => chooseDirectory("outputDirectory"),
    chooseAiDocumentsDirectory: () => chooseDirectory("aiDocumentsDirectory"),
    openMicrophoneSettings: () => api.openMicrophoneSettings(),
    openLogDirectory: () => api.openLogDirectory(),
    saveModelProvider,
    deleteModelProvider,
    saveProviderModel,
    deleteProviderModel,
    testProviderModel: (request: ProviderModelProbeRequest) => api.testProviderModel(request),
    discoverProviderModels: (request: ProviderModelProbeRequest) =>
      api.discoverProviderModels(request),
    listAiTemplates: (): Promise<AiTemplate[]> => api.listAiTemplates(),
    saveAiTemplate: (request: SaveAiTemplateRequest) => api.saveAiTemplate(request),
    cloneAiTemplate: (id: string, name: string) => api.cloneAiTemplate(id, name),
    archiveAiTemplate: (id: string) => api.archiveAiTemplate(id),
    completeFirstRun,
  }), [
    chooseDirectory,
    completeFirstRun,
    deleteModelProvider,
    deleteProviderModel,
    preferenceError,
    saveModelProvider,
    saveProviderModel,
    savePatch,
    setCaptureTargetHidden,
    savingPreferences,
    setFeatureModel,
  ]);
}

export type SettingsController = ReturnType<typeof useSettingsController>;
