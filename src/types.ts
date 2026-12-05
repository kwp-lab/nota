export type RecordingState =
  | "idle"
  | "preparing"
  | "recording"
  | "paused"
  | "interrupted"
  | "recovering"
  | "finalizing"
  | "completed"
  | "error";

export interface CaptureTarget {
  id: string;
  kind: "process";
  displayName: string;
  processId: number;
  executablePath: string;
  iconDataUrl: string | null;
  browser: boolean;
  priority: number;
}

export interface AudioDevice {
  id: string;
  name: string;
  direction: "render" | "capture";
  isDefaultCommunications: boolean;
  formFactor: string;
  active: boolean;
}

export type DeviceSelection =
  | { kind: "followDefaultCommunications" }
  | { kind: "fixed"; endpointId: string };

export type CaptureSelection =
  | { kind: "process"; targetId: string }
  | { kind: "system"; device: DeviceSelection };

export type AecMode = "auto" | "on" | "off";

export interface StartRecordingRequest {
  capture: CaptureSelection;
  microphone: DeviceSelection | null;
  aecMode: AecMode;
  outputDirectory: string;
}

export interface SourceStatus {
  healthy: boolean;
  label: string;
  detail?: string;
}

export interface RecordingSnapshot {
  sessionId: string | null;
  state: RecordingState;
  startedAt: string | null;
  activeDurationMs: number;
  bytesWritten: number;
  outputPath: string | null;
  system: SourceStatus;
  microphone: SourceStatus;
  microphoneSelection: DeviceSelection | null;
  aecStatus: "disabled" | "enabled" | "converging";
  fault: RecordingFault | null;
}

export interface RecordingFault {
  component: string;
  code: string;
  recoverable: boolean;
  userMessage: string;
  occurredAt: string;
}

export interface RecordingItem {
  id: string;
  title: string;
  path: string;
  createdAt: string;
  durationMs: number;
  sizeBytes: number;
  recovered: boolean;
  origin: "captured" | "imported";
  sourceFileName: string | null;
  sourceFormat: string | null;
  importedAt: string | null;
  transcription?: TranscriptionSummary | null;
}

export type AudioImportBatchStatus = "running" | "completed" | "cancelled";

export type AudioImportItemStatus =
  | "queued"
  | "probing"
  | "decoding"
  | "finalizing"
  | "completed"
  | "failed"
  | "skipped"
  | "cancelled";

export interface AudioImportItemSnapshot {
  id: string;
  fileName: string;
  status: AudioImportItemStatus;
  progressCurrentMs: number;
  progressTotalMs: number;
  errorMessage: string | null;
  recordingId: string | null;
}

export interface AudioImportBatchSnapshot {
  id: string;
  status: AudioImportBatchStatus;
  currentIndex: number;
  total: number;
  completed: number;
  failed: number;
  skipped: number;
  items: AudioImportItemSnapshot[];
}

export interface LevelEvent {
  system: number;
  microphone: number;
}

export type CapturePromptKind = "captureInterrupted" | "prolongedSilence";

export interface CapturePrompt {
  sessionId: string;
  targetName: string;
  kind: CapturePromptKind;
}

export interface AppSettings {
  outputDirectory: string;
  aiDocumentsDirectory: string;
  aecMode: AecMode;
  microphoneEnabled: boolean;
  firstRunComplete: boolean;
  shortcutsEnabled: boolean;
  toggleShortcut: string;
  stopShortcut: string;
  transcriptionModelId: string | null;
  voiceprintProviderId: string | null;
  autoTranscribe: boolean;
  autoTranscribeHotwordListId?: string | null;
  aiDocumentModelId: string | null;
  recordingTitleModelId?: string | null;
  autoTitle?: boolean;
  hiddenCaptureExecutables: string[];
}

export type AsrProviderKind = "funAsr" | "openAiCompatible" | "dashScope";

export interface ModelHotwordCapabilities {
  supported: boolean;
  mode: string;
  maxEntries: number;
  maxEntryChars: number;
  weightsSupported: boolean;
  defaultWeight: number | null;
  allowedWeights: number[];
  superHotwordWeight: number | null;
  maxSuperHotwords: number | null;
}

export type AsrApiKeyUpdate =
  | { kind: "keep" }
  | { kind: "replace"; value: string }
  | { kind: "clear" };

export interface HotwordListSummary {
  id: string;
  name: string;
  entryCount: number;
  weightedEntryCount: number;
  superHotwordCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface HotwordEntry {
  text: string;
  weight: number | null;
}

export interface HotwordListDocument {
  id: string;
  name: string;
  entries: HotwordEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface SaveHotwordListRequest {
  id: string | null;
  name: string;
  content: string;
}

export interface HotwordNormalization {
  line: number;
  code: "fullWidthColon" | "invalidWeight" | "zeroWeight";
  message: string;
}

export interface SaveHotwordListResult {
  document: HotwordListDocument;
  normalizations: HotwordNormalization[];
}

export interface TranscriptionOptions {
  providerId: string;
  providerName: string;
  providerKind: AsrProviderKind;
  modelId: string;
  speakerCountMin: number | null;
  speakerCountMax: number | null;
  cloudUpload: boolean;
  maxReliableAudioSeconds: number | null;
  hotwords: ModelHotwordCapabilities;
}

export type LlmProviderKind = "openAi" | "openAiCompatible";

export type ModelProviderKind = "dashScope" | "openAi" | "openAiCompatible" | "funAsr";

export type ModelType = "speech" | "text";

export type FeatureModel = "transcription" | "aiDocument" | "recordingTitle";

/** Where a recording's title came from; only `default` titles are renamed automatically. */
export type TitleSource = "default" | "ai" | "user";

export interface TitleChange {
  recording: RecordingItem;
  previousTitle: string;
  previousSource: TitleSource;
}

export interface TitleProgressEvent {
  recordingId: string;
  generating: boolean;
}

export interface RecordingTitleEvent {
  recordingId: string;
  change: TitleChange | null;
  error: string | null;
}

export interface ProviderModel {
  id: string;
  providerId: string;
  modelType: ModelType;
  modelId: string;
  inputTokenBudget: number | null;
  maxOutputTokens: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ModelProvider {
  id: string;
  name: string;
  kind: ModelProviderKind;
  baseUrl: string;
  hasApiKey: boolean;
  sharedKeyWith: string[];
  models: ProviderModel[];
  createdAt: string;
  updatedAt: string;
}

export interface SaveModelProviderRequest {
  id: string | null;
  name: string;
  kind: ModelProviderKind;
  baseUrl: string;
  apiKey: AsrApiKeyUpdate;
}

export interface SaveProviderModelRequest {
  id: string | null;
  providerId: string;
  modelType: ModelType;
  modelId: string;
  inputTokenBudget: number | null;
  maxOutputTokens: number | null;
}

export interface ModelProviderProbe {
  id: string | null;
  kind: ModelProviderKind;
  baseUrl: string;
  apiKey: AsrApiKeyUpdate;
}

export interface ProviderModelProbeRequest {
  provider: ModelProviderProbe;
  modelType: ModelType;
  modelId: string;
  inputTokenBudget: number | null;
  maxOutputTokens: number | null;
}

export interface DiscoveredModel {
  id: string;
  ownedBy: string | null;
  ready: boolean | null;
}

export interface ModelConnectionTest {
  reachable: boolean;
  level: "success" | "warning";
  message: string;
  models: DiscoveredModel[];
  device: string | null;
}

export type TranscriptionStatus =
  | "queued"
  | "preparing"
  | "transcribing"
  | "completed"
  | "failed"
  | "interrupted"
  | "cancelled";

export type TranscriptionProtocol =
  | "legacy_chunks"
  | "nota_batch_v1"
  | "dashscope_filetrans_v1"
  | "dashscope_filetrans_segmented_v1";

export type TranscriptionProgressPhase =
  | "preparing"
  | "uploading"
  | "queued"
  | "transcribing"
  | "diarizing"
  | "finalizing";

export type TranscriptionProgressUnit = "bytes" | "windows" | "steps" | "chunks";

export interface TranscriptionSummary {
  status: TranscriptionStatus;
  completedChunks: number;
  totalChunks: number;
  providerName: string;
  providerKind: AsrProviderKind;
  modelId: string;
  speakerCount: number | null;
  errorMessage: string | null;
  hasText: boolean;
  protocol: TranscriptionProtocol;
  voiceprintAnalysisSupported: boolean;
  progressPhase: TranscriptionProgressPhase | null;
  progressCurrent: number;
  progressTotal: number;
  progressUnit: TranscriptionProgressUnit | null;
  hotwordListName?: string | null;
  hotwordCount?: number;
  /** Zero-based segment a segmented DashScope generation is processing. */
  segmentIndex?: number | null;
  /** Number of segments of a segmented DashScope generation. */
  segmentCount?: number | null;
}

export interface TranscriptionVersionSummary {
  generation: number;
  providerName: string;
  providerKind: AsrProviderKind;
  modelId: string;
  speakerCount: number | null;
  protocol: TranscriptionProtocol;
  voiceprintAnalysisSupported: boolean;
  createdAt: string;
  completedAt: string;
  isCurrent: boolean;
  hotwordListName?: string | null;
  hotwordCount?: number;
}

export interface TranscriptSegment {
  startMs: number;
  endMs: number;
  text: string;
  speaker: string | null;
}

export interface TranscriptDocument {
  recordingId: string;
  generation: number;
  status: TranscriptionStatus;
  providerName: string;
  providerKind: AsrProviderKind;
  modelId: string;
  speakerCount: number | null;
  protocol: TranscriptionProtocol;
  voiceprintAnalysisSupported: boolean;
  language: string | null;
  text: string;
  segments: TranscriptSegment[];
  speakerNames: Record<string, string>;
  speakerAssignments: Record<string, RecordingSpeakerAssignment>;
  completedChunks: number;
  totalChunks: number;
  errorMessage: string | null;
  updatedAt: string;
  completedAt: string | null;
  hotwordListName?: string | null;
  hotwordCount?: number;
  /** The recording's meeting end point; later sentences are excluded. */
  meetingEndMs?: number | null;
  /** Sentences excluded by `meetingEndMs`. */
  hiddenSegmentCount?: number;
}

export interface RecordingSpeakerAssignment {
  participantId: string | null;
  displayName: string;
}

export interface VoiceprintSample {
  id: string;
  participantId: string;
  embeddingFingerprint: string;
  sourceRecordingId: string | null;
  sourceRecordingTitle: string | null;
  sourceSpeaker: string;
  previewStartMs: number;
  previewEndMs: number;
  previewAvailable: boolean;
  speechDurationMs: number;
  createdAt: string;
}

export interface ParticipantProfile {
  id: string;
  displayName: string;
  createdAt: string;
  updatedAt: string;
  samples: VoiceprintSample[];
}

export interface SpeakerIdentificationCandidate {
  rawSpeaker: string;
  totalSpeechMs: number;
  previewStartMs: number;
  previewEndMs: number;
  embeddingExtracted: boolean;
  sampleStatus: "enrollable" | "preview_only" | "unavailable";
  statusMessage: string | null;
  errorMessage: string | null;
  suggestedParticipantId: string | null;
  suggestedParticipantName: string | null;
  matchScore: number | null;
}

export interface SpeakerIdentificationSession {
  id: string;
  recordingId: string;
  speakerCount: number;
  voiceprintCount: number;
  candidates: SpeakerIdentificationCandidate[];
}

export interface SpeakerIdentificationAssignment {
  rawSpeaker: string;
  participantId: string | null;
  newDisplayName: string | null;
  saveVoiceprint?: boolean;
}

export interface TranscriptionEvent {
  recordingId: string;
  summary: TranscriptionSummary;
}

export interface AiTemplate {
  id: string;
  name: string;
  description: string;
  builtinKey: string | null;
  taskInstructions: string;
  outputRequirements: string;
  requiresSpeakerLabels: boolean;
  revision: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SaveAiTemplateRequest {
  id: string | null;
  name: string;
  description: string;
  taskInstructions: string;
  outputRequirements: string;
  requiresSpeakerLabels: boolean;
}

export interface AiMeetingProfile {
  recordingId: string;
  workspacePath: string;
  meetingContext: string;
  updatedAt: string;
}

/** Stored version modes. `revise` only appears on historical versions. */
export type AiGenerationMode = "create" | "regenerate" | "revise";
/** Modes a new generation request may use. */
export type AiGenerationRequestMode = Exclude<AiGenerationMode, "revise">;
export type AiGenerationStatus =
  | "queued"
  | "generating"
  | "completed"
  | "failed"
  | "cancelled"
  | "interrupted";
export type AiFileState = "pending" | "ready" | "modified" | "missing";

export interface AiDocumentVersion {
  id: string;
  documentId: string;
  versionNumber: number;
  mode: AiGenerationMode;
  parentVersionId: string | null;
  status: AiGenerationStatus;
  filePath: string | null;
  fileState: AiFileState;
  providerName: string;
  providerKind: LlmProviderKind;
  modelId: string;
  templateName: string;
  templateRevision: number;
  transcriptionGeneration: number;
  estimatedInputTokens: number;
  inputTokens: number | null;
  outputTokens: number | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface AiDocument {
  id: string;
  recordingId: string;
  templateId: string;
  title: string;
  requirements: string;
  templateName: string;
  templateBuiltinKey: string | null;
  latestVersion: AiDocumentVersion | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiWorkspace {
  profile: AiMeetingProfile;
  documents: AiDocument[];
  templates: AiTemplate[];
}

export interface AiGenerationDraftRequest {
  recordingId: string;
  mode: AiGenerationRequestMode;
  documentId: string | null;
  templateId: string | null;
  title: string | null;
  meetingContext: string;
  documentRequirements: string;
  runRequest: string;
  modelRef: string | null;
}

export interface AiGenerationRequest extends AiGenerationDraftRequest {
  estimatedInputTokens: number;
}

export interface AiGenerationRequestPreview {
  providerKind: LlmProviderKind;
  requestBody: unknown;
}

export interface AiGenerationDetails {
  versionId: string;
  requestBody: unknown | null;
  responseBody: unknown | null;
}

export interface AiDocumentContent {
  version: AiDocumentVersion;
  markdown: string;
}

export interface AiGenerationEvent {
  recordingId: string;
  documentId: string;
  version: AiDocumentVersion;
}
