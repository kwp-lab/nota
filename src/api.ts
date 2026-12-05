import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getVersion } from "@tauri-apps/api/app";
import type {
  AiDocumentContent,
  AiDocumentVersion,
  AiGenerationDetails,
  AiGenerationDraftRequest,
  AiGenerationEvent,
  AiGenerationRequest,
  AiGenerationRequestPreview,
  AiTemplate,
  AiWorkspace,
  AppSettings,
  AudioDevice,
  AudioImportBatchSnapshot,
  CapturePrompt,
  CaptureSelection,
  CaptureTarget,
  DeviceSelection,
  DiscoveredModel,
  FeatureModel,
  HotwordListDocument,
  HotwordListSummary,
  LevelEvent,
  ModelConnectionTest,
  ModelProvider,
  ParticipantProfile,
  ProviderModel,
  ProviderModelProbeRequest,
  RecordingItem,
  RecordingSnapshot,
  RecordingTitleEvent,
  SaveAiTemplateRequest,
  SaveHotwordListRequest,
  SaveHotwordListResult,
  SaveModelProviderRequest,
  SaveProviderModelRequest,
  SpeakerIdentificationAssignment,
  SpeakerIdentificationSession,
  StartRecordingRequest,
  TitleChange,
  TitleProgressEvent,
  TitleSource,
  TranscriptDocument,
  TranscriptionEvent,
  TranscriptionOptions,
  TranscriptionSummary,
  TranscriptionVersionSummary,
} from "./types";

export const api = {
  getAppVersion: getVersion,
  listCaptureTargets: () => invoke<CaptureTarget[]>("list_capture_targets"),
  listAudioDevices: () => invoke<AudioDevice[]>("list_audio_devices"),
  getSettings: () => invoke<AppSettings>("get_settings"),
  saveSettings: (settings: AppSettings) =>
    invoke<void>("save_settings", { settings }),
  listHotwordLists: () => invoke<HotwordListSummary[]>("list_hotword_lists"),
  getHotwordList: (id: string) =>
    invoke<HotwordListDocument>("get_hotword_list", { id }),
  saveHotwordList: (request: SaveHotwordListRequest) =>
    invoke<SaveHotwordListResult>("save_hotword_list", { request }),
  deleteHotwordList: (id: string) => invoke<void>("delete_hotword_list", { id }),
  getSnapshot: () => invoke<RecordingSnapshot>("get_recording_snapshot"),
  recordingOverlayReady: (sessionId: string) =>
    invoke<void>("recording_overlay_ready", { sessionId }),
  resizeRecordingOverlay: (expanded: boolean, hasError: boolean) =>
    invoke<void>("resize_recording_overlay", { expanded, hasError }),
  dragRecordingOverlay: () => invoke<void>("drag_recording_overlay"),
  nudgeRecordingOverlay: (direction: "left" | "right" | "up" | "down") =>
    invoke<void>("nudge_recording_overlay", { direction }),
  showRecordingMainWindow: () => invoke<void>("show_recording_main_window"),
  getCapturePrompt: () => invoke<CapturePrompt | null>("get_capture_prompt"),
  respondCapturePrompt: (sessionId: string, stopAndSave: boolean) =>
    invoke<RecordingSnapshot>("respond_capture_prompt", {
      sessionId,
      stopAndSave,
    }),
  resizeCapturePrompt: (height: number) =>
    invoke<void>("resize_capture_prompt", { height }),
  startRecording: (request: StartRecordingRequest) =>
    invoke<RecordingSnapshot>("start_recording", { request }),
  pauseRecording: () => invoke<RecordingSnapshot>("pause_recording"),
  resumeRecording: () => invoke<RecordingSnapshot>("resume_recording"),
  stopRecording: () => invoke<RecordingSnapshot>("stop_recording"),
  switchCaptureSource: (capture: CaptureSelection) =>
    invoke<RecordingSnapshot>("switch_capture_source", { capture }),
  setMicrophoneEnabled: (microphone: DeviceSelection | null) =>
    invoke<RecordingSnapshot>("set_microphone_enabled", { microphone }),
  listRecordings: () => invoke<RecordingItem[]>("list_recordings"),
  startAudioImport: (paths: string[]) =>
    invoke<AudioImportBatchSnapshot>("start_audio_import", { paths }),
  getAudioImportSnapshot: () =>
    invoke<AudioImportBatchSnapshot | null>("get_audio_import_snapshot"),
  cancelAudioImport: () =>
    invoke<AudioImportBatchSnapshot>("cancel_audio_import"),
  prepareRecordingPlayback: (id: string) =>
    invoke<string>("prepare_recording_playback", { id }),
  listRecoverable: () => invoke<RecordingItem[]>("list_recoverable_recordings"),
  recoverRecording: (id: string) =>
    invoke<RecordingItem>("recover_recording", { id }),
  deleteRecoverable: (id: string) =>
    invoke<void>("delete_recoverable_recording", { id }),
  renameRecording: (id: string, title: string) =>
    invoke<RecordingItem>("rename_recording", { id, title }),
  generateRecordingTitle: (recordingId: string) =>
    invoke<TitleChange>("generate_recording_title", { recordingId }),
  listGeneratingTitles: () => invoke<string[]>("list_generating_titles"),
  restoreRecordingTitle: (recordingId: string, title: string, titleSource: TitleSource) =>
    invoke<RecordingItem>("restore_recording_title", { recordingId, title, titleSource }),
  revealRecording: (id: string) => invoke<void>("reveal_recording", { id }),
  deleteRecording: (
    id: string,
    permanent: boolean,
    deleteAiDocuments = false,
  ) => invoke<void>("delete_recording", { id, permanent, deleteAiDocuments }),
  openMicrophoneSettings: () => invoke<void>("open_microphone_settings"),
  openLogDirectory: () => invoke<void>("open_log_directory"),
  quitApplication: (stopAndSave: boolean) =>
    invoke<void>("quit_application", { stopAndSave }),
  listModelProviders: () => invoke<ModelProvider[]>("list_model_providers"),
  saveModelProvider: (request: SaveModelProviderRequest) =>
    invoke<ModelProvider>("save_model_provider", { request }),
  deleteModelProvider: (id: string) =>
    invoke<void>("delete_model_provider", { id }),
  saveProviderModel: (request: SaveProviderModelRequest) =>
    invoke<ProviderModel>("save_provider_model", { request }),
  deleteProviderModel: (id: string) =>
    invoke<void>("delete_provider_model", { id }),
  setFeatureModel: (feature: FeatureModel, modelRef: string | null) =>
    invoke<AppSettings>("set_feature_model", { feature, modelRef }),
  testProviderModel: (request: ProviderModelProbeRequest) =>
    invoke<ModelConnectionTest>("test_provider_model", { request }),
  discoverProviderModels: (request: ProviderModelProbeRequest) =>
    invoke<DiscoveredModel[]>("discover_provider_models", { request }),
  getTranscriptionOptions: (modelRef: string) =>
    invoke<TranscriptionOptions>("get_transcription_options", { modelRef }),
  listAiTemplates: () => invoke<AiTemplate[]>("list_ai_templates"),
  saveAiTemplate: (request: SaveAiTemplateRequest) =>
    invoke<AiTemplate>("save_ai_template", { request }),
  cloneAiTemplate: (id: string, name: string) =>
    invoke<AiTemplate>("clone_ai_template", { id, name }),
  archiveAiTemplate: (id: string) =>
    invoke<void>("archive_ai_template", { id }),
  getAiWorkspace: (recordingId: string) =>
    invoke<AiWorkspace>("get_ai_workspace", { recordingId }),
  previewAiGenerationRequest: (request: AiGenerationDraftRequest) =>
    invoke<AiGenerationRequestPreview>("preview_ai_generation_request", { request }),
  copyAiRequestBody: (requestBody: string) =>
    invoke<void>("copy_ai_request_body", { requestBody }),
  copyAiGenerationJson: (json: string) =>
    invoke<void>("copy_ai_generation_json", { json }),
  listAiDocumentVersions: (documentId: string) =>
    invoke<AiDocumentVersion[]>("list_ai_document_versions", { documentId }),
  generateAiDocument: (request: AiGenerationRequest) =>
    invoke<AiDocumentVersion>("generate_ai_document", { request }),
  cancelAiGeneration: (versionId: string) =>
    invoke<AiDocumentVersion>("cancel_ai_generation", { versionId }),
  readAiDocumentVersion: (versionId: string) =>
    invoke<AiDocumentContent>("read_ai_document_version", { versionId }),
  readAiGenerationDetails: (versionId: string) =>
    invoke<AiGenerationDetails>("read_ai_generation_details", { versionId }),
  relinkAiDocumentVersion: (versionId: string, path: string) =>
    invoke<AiDocumentVersion>("relink_ai_document_version", {
      versionId,
      path,
    }),
  findAiDocumentVersion: (versionId: string, workspacePath: string) =>
    invoke<AiDocumentVersion>("find_ai_document_version", {
      versionId,
      workspacePath,
    }),
  openAiDocumentVersion: (versionId: string) =>
    invoke<void>("open_ai_document_version", { versionId }),
  revealAiDocumentVersion: (versionId: string) =>
    invoke<void>("reveal_ai_document_version", { versionId }),
  copyAiDocumentVersion: (versionId: string) =>
    invoke<void>("copy_ai_document_version", { versionId }),
  copyAiDocumentPath: (versionId: string) =>
    invoke<void>("copy_ai_document_path", { versionId }),
  exportAiDocumentPdf: (versionId: string, path: string) =>
    invoke<void>("export_ai_document_pdf", { versionId, path }),
  revealAiDocumentPdf: (path: string) =>
    invoke<void>("reveal_ai_document_pdf", { path }),
  startTranscription: (
    recordingId: string,
    modelRef?: string | null,
    speakerCount: number | null = null,
    hotwordListId: string | null = null,
  ) =>
    invoke<TranscriptionSummary>("start_transcription", {
      recordingId,
      modelRef: modelRef ?? null,
      speakerCount,
      hotwordListId,
    }),
  cancelTranscription: (recordingId: string) =>
    invoke<TranscriptionSummary>("cancel_transcription", { recordingId }),
  resumeTranscription: (recordingId: string) =>
    invoke<TranscriptionSummary>("resume_transcription", { recordingId }),
  getTranscript: (recordingId: string) =>
    invoke<TranscriptDocument>("get_transcript", { recordingId }),
  listTranscriptionVersions: (recordingId: string) =>
    invoke<TranscriptionVersionSummary[]>("list_transcription_versions", { recordingId }),
  selectTranscriptionVersion: (recordingId: string, generation: number) =>
    invoke<TranscriptDocument>("select_transcription_version", { recordingId, generation }),
  copyTranscript: (recordingId: string) =>
    invoke<void>("copy_transcript", { recordingId }),
  setRecordingMeetingEnd: (recordingId: string, endMs: number | null) =>
    invoke<TranscriptDocument>("set_recording_meeting_end", { recordingId, endMs }),
  exportTranscript: (recordingId: string, path: string) =>
    invoke<void>("export_transcript", { recordingId, path }),
  revealTranscriptExport: (path: string) =>
    invoke<void>("reveal_transcript_export", { path }),
  identifyRecordingSpeakers: (recordingId: string, providerId?: string | null) =>
    invoke<SpeakerIdentificationSession>("identify_recording_speakers", {
      recordingId,
      providerId: providerId ?? null,
    }),
  saveSpeakerIdentification: (
    sessionId: string,
    assignments: SpeakerIdentificationAssignment[],
  ) => invoke<TranscriptDocument>("save_speaker_identification", {
    sessionId,
    assignments,
  }),
  updateRecordingSpeakerAssignments: (
    recordingId: string,
    assignments: SpeakerIdentificationAssignment[],
    generation: number,
  ) => invoke<TranscriptDocument>("update_recording_speaker_assignments", {
    recordingId,
    assignments,
    generation,
  }),
  discardSpeakerIdentification: (sessionId: string) =>
    invoke<void>("discard_speaker_identification", { sessionId }),
  listParticipants: () => invoke<ParticipantProfile[]>("list_participants"),
  renameParticipant: (id: string, displayName: string) =>
    invoke<ParticipantProfile[]>("rename_participant", { id, displayName }),
  deleteParticipant: (id: string) =>
    invoke<ParticipantProfile[]>("delete_participant", { id }),
  deleteVoiceprint: (id: string) =>
    invoke<ParticipantProfile[]>("delete_voiceprint", { id }),
  hasActiveTranscription: () =>
    invoke<boolean>("has_active_transcription"),
  onSnapshot: (handler: (snapshot: RecordingSnapshot) => void) =>
    listen<RecordingSnapshot>("recording://snapshot", (event) =>
      handler(event.payload),
    ),
  onLevels: (handler: (levels: LevelEvent) => void) =>
    listen<LevelEvent>("recording://levels", (event) =>
      handler(event.payload),
    ),
  onCapturePromptUpdated: (handler: (prompt: CapturePrompt) => void) =>
    listen<CapturePrompt>("capture://prompt-updated", (event) =>
      handler(event.payload),
    ),
  onRequestStart: (
    handler: (mode: "process" | "system" | "current") => void,
  ) =>
    listen<"process" | "system" | "current">(
      "recording://request-start",
      (event) => handler(event.payload),
    ),
  onRequestExit: (handler: () => void) =>
    listen<void>("recording://request-exit", handler),
  onAsrStatus: (handler: (event: TranscriptionEvent) => void) =>
    listen<TranscriptionEvent>("asr://status", (event) =>
      handler(event.payload),
    ),
  onAiStatus: (handler: (event: AiGenerationEvent) => void) =>
    listen<AiGenerationEvent>("ai://status", (event) =>
      handler(event.payload),
    ),
  onRecordingTitleProgress: (handler: (event: TitleProgressEvent) => void) =>
    listen<TitleProgressEvent>("recording://title-progress", (event) =>
      handler(event.payload),
    ),
  onRecordingTitle: (handler: (event: RecordingTitleEvent) => void) =>
    listen<RecordingTitleEvent>("recording://title", (event) =>
      handler(event.payload),
    ),
  onAudioImportStatus: (handler: (snapshot: AudioImportBatchSnapshot) => void) =>
    listen<AudioImportBatchSnapshot>("audio-import://status", (event) =>
      handler(event.payload),
    ),
};

export type { UnlistenFn };
