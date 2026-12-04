import type {
  AppSettings,
  CaptureTarget,
  ModelProvider,
} from "../../types";
import type { ToastTone } from "../ToastRegion";
import type { SettingsController } from "./hooks/useSettingsController";

export type SettingsRoute =
  | "setup"
  | "recording"
  | "transcription"
  | "aiDocuments"
  | "aiTemplates"
  | "modelProviders"
  | "shortcuts"
  | "diagnostics"
  | "about";

export interface SettingsModel {
  settings: AppSettings;
  modelProviders: ModelProvider[];
  microphoneCount: number;
  appVersion: string;
  recordingActive: boolean;
  captureTargets: CaptureTarget[];
}

export interface SettingsActions {
  onSettingsChange: (settings: AppSettings) => void;
  onModelProvidersChange: (providers: ModelProvider[]) => void;
  onFirstRunComplete: () => void;
  onEditorDirtyChange: (dirty: boolean) => void;
  onToast: (tone: ToastTone, message: string) => void;
  onError: (error: unknown) => void;
}

export interface SettingsWorkspaceProps {
  controller: SettingsController;
  route: SettingsRoute;
  onRouteChange: (route: SettingsRoute) => void;
  model: SettingsModel;
  actions: SettingsActions;
}

export const parentSettingsRoute = (route: SettingsRoute): SettingsRoute => {
  if (route === "aiTemplates") return "aiDocuments";
  return route;
};
