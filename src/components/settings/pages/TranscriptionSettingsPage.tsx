import { Bot, Heading, ShieldCheck, Sparkles, Wifi } from "lucide-react";
import { findModel, modelsOfType } from "../../../modelProviders";
import { ModelOptions } from "../../ModelOptions";
import type { SettingsController } from "../hooks/useSettingsController";
import { SelectControl, SettingsCard, SettingsPageHeader, SettingsSection } from "../SettingsPrimitives";
import type { SettingsModel } from "../types";

export function TranscriptionSettingsPage(props: {
  model: SettingsModel;
  controller: SettingsController;
  onManageProviders: () => void;
}) {
  const providers = props.model.modelProviders;
  const active = findModel(providers, props.model.settings.transcriptionModelId);
  const speechModels = modelsOfType(providers, "speech");
  const titleModel = findModel(providers, props.model.settings.recordingTitleModelId);
  const textModels = modelsOfType(providers, "text");

  return (
    <div className="settings-preference-page">
      <SettingsPageHeader
        title="语音转写"
        description="选择默认转写模型与转写行为。"
      />
      <SettingsSection title="默认行为">
        <SettingsCard
          icon={<Bot size={17} />}
          title="默认转写模型"
          description={active
            ? `${active.provider.name} · ${active.model.modelId}`
            : speechModels.length
              ? "未选择模型时仍可正常录音"
              : "尚未添加语音模型，未选择模型时仍可正常录音"}
        >
          <SelectControl
            aria-label="默认转写模型"
            disabled={!speechModels.length}
            value={props.model.settings.transcriptionModelId ?? ""}
            onChange={(event) => void props.controller
              .setFeatureModel("transcription", event.target.value || null)
              .catch(() => undefined)}
          >
            <ModelOptions providers={providers} modelType="speech" emptyLabel="未选择" />
          </SelectControl>
        </SettingsCard>
        <SettingsCard
          icon={<Wifi size={17} />}
          title="录音结束后自动转写"
          description={active?.provider.kind === "dashScope"
            ? "停止并保存后会上传完整录音至阿里云；录音进行中不会上传。"
            : "仅在停止并保存后开始；录音进行中不会上传。"}
        >
          <input
            type="checkbox"
            aria-label="录音结束后自动转写"
            disabled={!active}
            checked={props.model.settings.autoTranscribe}
            onChange={(event) => void props.controller
              .savePatch({ autoTranscribe: event.target.checked })
              .catch(() => undefined)}
          />
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title="录音标题">
        <SettingsCard
          icon={<Heading size={17} />}
          title="标题模型"
          description={titleModel
            ? `${titleModel.provider.name} · ${titleModel.model.modelId}`
            : textModels.length
              ? "选择一个响应快的文本模型，用于根据转写生成录音标题"
              : "尚未添加文本模型"}
        >
          <SelectControl
            aria-label="标题模型"
            disabled={!textModels.length}
            value={props.model.settings.recordingTitleModelId ?? ""}
            onChange={(event) => void props.controller
              .setFeatureModel("recordingTitle", event.target.value || null)
              .catch(() => undefined)}
          >
            <ModelOptions providers={providers} modelType="text" emptyLabel="未选择" />
          </SelectControl>
        </SettingsCard>
        <SettingsCard
          icon={<Sparkles size={17} />}
          title="转写完成后自动生成标题"
          description="只改仍是默认名称的录音；导入或手动改过名的录音保持不变。"
        >
          <input
            type="checkbox"
            aria-label="转写完成后自动生成标题"
            disabled={!titleModel}
            checked={Boolean(props.model.settings.autoTitle)}
            onChange={(event) => void props.controller
              .savePatch({ autoTitle: event.target.checked })
              .catch(() => undefined)}
          />
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title="模型">
        <SettingsCard
          icon={<Bot size={17} />}
          title="管理模型供应商"
          description={`${speechModels.length} 个语音模型`}
          onClick={props.onManageProviders}
        />
      </SettingsSection>
      <div className="settings-privacy-note">
        <ShieldCheck size={17} />
        <span>只有手动开始转写或开启自动转写后，录音才会发送到所选模型的供应商；生成标题时，会把转写摘录发送到标题模型的供应商。</span>
      </div>
    </div>
  );
}
