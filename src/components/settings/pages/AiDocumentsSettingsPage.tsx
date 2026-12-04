import { Bot, FileText, Folder } from "lucide-react";
import { findModel, modelsOfType } from "../../../modelProviders";
import { ModelOptions } from "../../ModelOptions";
import type { SettingsController } from "../hooks/useSettingsController";
import { SelectControl, SettingsCard, SettingsPageHeader, SettingsSection } from "../SettingsPrimitives";
import type { SettingsModel } from "../types";

export function AiDocumentsSettingsPage(props: {
  model: SettingsModel;
  controller: SettingsController;
  onManageProviders: () => void;
  onManageTemplates: () => void;
}) {
  const providers = props.model.modelProviders;
  const active = findModel(providers, props.model.settings.aiDocumentModelId);
  const textModels = modelsOfType(providers, "text");

  return (
    <div className="settings-preference-page">
      <SettingsPageHeader
        title="AI 文档"
        description="选择生成 Markdown 所用的模型，并管理模板。"
      />
      <SettingsSection title="默认行为">
        <SettingsCard
          icon={<Bot size={17} />}
          title="默认文档模型"
          description={active
            ? `${active.provider.name} · ${active.model.modelId}`
            : textModels.length ? "未选择" : "尚未添加文本模型"}
        >
          <SelectControl
            aria-label="默认文档模型"
            disabled={!textModels.length}
            value={props.model.settings.aiDocumentModelId ?? ""}
            onChange={(event) => void props.controller
              .setFeatureModel("aiDocument", event.target.value || null)
              .catch(() => undefined)}
          >
            <ModelOptions providers={providers} modelType="text" emptyLabel="未选择" />
          </SelectControl>
        </SettingsCard>
        <SettingsCard
          icon={<Folder size={17} />}
          title="Markdown 保存目录"
          description={props.model.settings.aiDocumentsDirectory}
          className="settings-path-card"
        >
          <button
            type="button"
            className="button secondary"
            onClick={() => void props.controller.chooseAiDocumentsDirectory().catch(() => undefined)}
          >
            更改
          </button>
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title="管理">
        <SettingsCard
          icon={<Bot size={17} />}
          title="管理模型供应商"
          description={`${textModels.length} 个文本模型`}
          onClick={props.onManageProviders}
        />
        <SettingsCard
          icon={<FileText size={17} />}
          title="管理 AI 模板"
          description="查看内置模板，创建和维护自定义模板"
          onClick={props.onManageTemplates}
        />
      </SettingsSection>
      <div className="settings-privacy-note">
        <FileText size={17} />
        <span>只有手动生成 AI 文档时，转写内容才会发送到所选模型的供应商。</span>
      </div>
    </div>
  );
}
