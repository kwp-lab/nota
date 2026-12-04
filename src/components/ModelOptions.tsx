import { providerReady } from "../modelProviders";
import type { ModelProvider, ModelType } from "../types";

/**
 * Options for a model select: one group per provider, listing only models of
 * the requested type. Models of a provider that is not ready are disabled.
 */
export function ModelOptions(props: {
  providers: ModelProvider[];
  modelType: ModelType;
  emptyLabel?: string;
  readyOnly?: boolean;
}) {
  const groups = props.providers
    .map((provider) => ({
      provider,
      ready: providerReady(provider),
      models: provider.models.filter((model) => model.modelType === props.modelType),
    }))
    .filter((group) => group.models.length > 0 && (!props.readyOnly || group.ready));
  return (
    <>
      {props.emptyLabel !== undefined && <option value="">{props.emptyLabel}</option>}
      {groups.map((group) => (
        <optgroup key={group.provider.id} label={group.provider.name}>
          {group.models.map((model) => (
            <option key={model.id} value={model.id} disabled={!group.ready}>
              {group.provider.name} / {model.modelId}{group.ready ? "" : "（缺少 API Key）"}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
