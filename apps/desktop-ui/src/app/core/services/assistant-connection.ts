import {
  type AccountProfile,
  type AgentProtocol,
  type ModelProfile,
  type ModelProfileInput,
  profileServes,
  resolveAccountProfileId,
} from '../models/agent.models';
import { OFFICIAL_MODEL_PREFIX } from '../models/launch-model-choice';
import { isTauriRuntime } from './tauri-runtime';

export type ConnectionChoice = 'cli' | 'api' | 'default';

export function apiProfileId(agent: AgentProtocol): string {
  return `terminex-${agent}-api`;
}

/** The only value saved in the webview is the billing choice, never the key. */
export function readConnection(agent: AgentProtocol): ConnectionChoice {
  try {
    if (isTauriRuntime()) {
      const choice = localStorage.getItem(`terminex.connection.${agent}`);
      if (choice === 'api' || choice === 'cli') return choice;
    }
  } catch {
    /* Continue to respect the existing defaults if storage is unavailable. */
  }
  return 'default';
}

export function saveConnection(agent: AgentProtocol, choice: ConnectionChoice): void {
  const name = `terminex.connection.${agent}`;
  if (choice === 'default') localStorage.removeItem(name);
  else localStorage.setItem(name, choice);
}

export function apiProfile(agent: AgentProtocol, apiKey: string): ModelProfileInput {
  const claude = agent === 'claude';
  return {
    id: apiProfileId(agent),
    name: claude ? 'Anthropic API key' : 'OpenAI API key',
    provider: claude ? 'Anthropic' : 'OpenAI',
    isDefault: false,
    claudeEnabled: claude,
    claudeModel: claude ? 'sonnet' : '',
    claudeBaseUrl: claude ? 'https://api.anthropic.com' : undefined,
    codexEnabled: !claude,
    codexModel: '',
    codexBaseUrl: claude ? undefined : 'https://api.openai.com/v1',
    apiKey: apiKey.trim(),
  };
}

/** A new terminal can choose a different account or model after these defaults are applied.
 * Restores keep the specific model and account recorded on the terminal. */
export function connectionDefaults(
  agent: AgentProtocol,
  profiles: readonly ModelProfile[],
  accounts: readonly AccountProfile[],
  choice = readConnection(agent),
) {
  const eligible = profiles.filter((profile) => profileServes(profile, agent));
  const system = accounts.find((profile) => profile.agentType === agent && profile.isSystem);
  const api = eligible.find((profile) => profile.id === apiProfileId(agent));
  const custom = eligible.filter((profile) => profile !== api);
  const model =
    choice === 'api' && api
      ? api
      : choice === 'default'
        ? (custom.find((profile) => profile.isDefault) ?? custom[0])
        : undefined;
  const accountId = resolveAccountProfileId(
    accounts,
    agent,
    choice === 'default' ? undefined : system?.id,
  );
  return {
    modelId: model?.id ?? OFFICIAL_MODEL_PREFIX,
    accountId,
    api,
    system,
    usingApi: !!api && model === api,
    usingCli:
      !!system &&
      accountId === system.id &&
      (!model ||
        (!model.hasCredential && !(agent === 'claude' ? model.claudeBaseUrl : model.codexBaseUrl))),
  };
}
