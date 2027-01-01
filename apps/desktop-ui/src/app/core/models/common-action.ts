import type {
  CommonAction,
  CommonActionCategory,
  TerminalSession,
  TerminalStatus,
} from './workspace.models';

export const COMMON_ACTION_CATEGORIES: readonly { value: CommonActionCategory; label: string }[] = [
  { value: 'develop', label: 'Development' },
  { value: 'test', label: 'Tests' },
  { value: 'build', label: 'Build' },
  { value: 'quality', label: 'Code quality' },
  { value: 'tools', label: 'Developer tools' },
  { value: 'custom', label: 'Other actions' },
];

export const MAX_ACTION_SUGGESTIONS = 20;
export const MAX_ACTION_ENVIRONMENT_VARIABLES = 100;
export const MAX_ACTION_ENVIRONMENT_VALUE_LENGTH = 16_384;
const ENVIRONMENT_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_SUGGESTIONS_LENGTH = 100_000;
const ABSOLUTE_ACTION_DIRECTORY = /^(?:[a-z]:[\\/]|\\\\|\/)/i;
const FIELD_RULES = {
  name: { label: 'Name', max: 100, required: true },
  command: { label: 'Command', max: 4000, required: true },
  workingDirectory: { label: 'Working directory', max: 2000, required: true },
  description: { label: 'Description', max: 2000, required: false },
} as const;

/** Values are literal process environment strings, not shell expressions or dotenv syntax. */
export function validateActionEnvironment(value: unknown): Record<string, string> {
  if (value == null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('Environment variables must be a key-value object.');
  const entries = Object.entries(value);
  if (entries.length > MAX_ACTION_ENVIRONMENT_VARIABLES)
    throw new Error(`Use at most ${MAX_ACTION_ENVIRONMENT_VARIABLES} environment variables.`);
  for (const [name, content] of entries) {
    if (!ENVIRONMENT_NAME.test(name)) throw new Error('Variable names must start with a letter or underscore and contain only letters, digits and underscores.');
    if (typeof content !== 'string') throw new Error('Environment values must be strings.');
    if (content.includes('\0')) throw new Error('Environment values cannot contain null characters.');
    if (content.length > MAX_ACTION_ENVIRONMENT_VALUE_LENGTH)
      throw new Error(`Limit environment values to ${MAX_ACTION_ENVIRONMENT_VALUE_LENGTH} characters.`);
  }
  return Object.fromEntries(entries);
}

export function validateCommonAction(value: unknown): Omit<CommonAction, 'id' | 'terminalId'> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Action must be a JSON object.');
  const action = value as Record<string, unknown>;
  const field = (key: keyof typeof FIELD_RULES): string => {
    const { label, max, required } = FIELD_RULES[key];
    const value = action[key] ?? '';
    if (typeof value !== 'string') throw new Error(`${label} must be text.`);
    if (required && !value.trim()) throw new Error(`${label} is required.`);
    if (value.length > max) throw new Error(`${label} cannot exceed ${max} characters.`);
    if (/[\x00-\x1f\x7f]/.test(value)) throw new Error(`${label} cannot contain line breaks or control characters.`);
    return value.trim();
  };
  const workingDirectory = field('workingDirectory');
  if (!ABSOLUTE_ACTION_DIRECTORY.test(workingDirectory))
    throw new Error('Use an absolute working directory such as D:/project or /home/project.');
  const category = action['category'];
  const environment = validateActionEnvironment(action['environment']);
  if (category != null && !COMMON_ACTION_CATEGORIES.some((item) => item.value === category))
    throw new Error('Choose a valid category.');
  return {
    name: field('name'),
    command: field('command'),
    workingDirectory,
    description: field('description'),
    ...(Object.keys(environment).length ? { environment } : {}),
    ...(category == null ? {} : { category: category as CommonActionCategory }),
  };
}

/** Only accept a complete array or a single Markdown JSON block, never arbitrary surrounding prose. */
export function parseActionSuggestions(json: string, projectDirectory?: string): Omit<CommonAction, 'id' | 'terminalId'>[] {
  if (json.length > MAX_SUGGESTIONS_LENGTH) throw new Error('Suggestions too long.');
  const text = json.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, '$1');
  let values: unknown;
  try {
    values = JSON.parse(text);
  } catch {
    throw new Error('Paste a complete JSON array or JSON code block.');
  }
  if (!Array.isArray(values) || values.length > MAX_ACTION_SUGGESTIONS)
    throw new Error(`Use a JSON array with at most ${MAX_ACTION_SUGGESTIONS} suggestions.`);
  return values.map((value, index) => {
    try {
      if (projectDirectory && value && typeof value === 'object' && !Array.isArray(value)) {
        const action = value as Record<string, unknown>;
        return validateCommonAction({ ...action,
          workingDirectory: resolveSuggestedDirectory(action['workingDirectory'], projectDirectory),
        });
      }
      return validateCommonAction(value);
    } catch (error) {
      throw new Error(
        `Item ${index + 1}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  });
}

/** Resolve AI-relative paths on the project host, independently of the viewing browser's OS. */
function resolveSuggestedDirectory(value: unknown, projectDirectory: string): string {
  if (value == null || value === '') return projectDirectory;
  if (typeof value !== 'string') throw new Error('Working directory must be text.');
  if (value.length > FIELD_RULES.workingDirectory.max || /[\x00-\x1f\x7f]/.test(value))
    throw new Error('Working directory is too long or contains control characters.');
  const directory = value.trim();
  if (!directory) return projectDirectory;
  const windows = /^(?:[a-z]:[\\/]|\\\\|\/\/)/i.test(projectDirectory);
  const driveRelative = windows && /^[\\/](?![\\/])/.test(directory);
  if (ABSOLUTE_ACTION_DIRECTORY.test(directory) && !driveRelative) return directory;
  if (/^(?:[a-z]:|~(?:[\\/]|$)|\$|%[^%]+%)/i.test(directory)
      || /\$\{|\$\(|%[a-z_][a-z0-9_]*%|(?:^|[\\/])\$[a-z_]/i.test(directory))
    throw new Error('Expand variables and placeholders into an absolute path.');
  if (!ABSOLUTE_ACTION_DIRECTORY.test(projectDirectory)) throw new Error('Use an absolute project path.');
  const base = windows ? projectDirectory.replaceAll('\\', '/') : projectDirectory;
  const relative = windows ? directory.replaceAll('\\', '/') : directory;
  let root = '/';
  let remainder = base.slice(1);
  if (/^[a-z]:\//i.test(base)) {
    root = base.slice(0, 3);
    remainder = base.slice(3);
  } else if (windows && base.startsWith('//')) {
    const parts = base.slice(2).split('/').filter(Boolean);
    if (parts.length < 2) throw new Error('Network paths must include a server and share name.');
    root = `//${parts.shift()}/${parts.shift()}/`;
    remainder = parts.join('/');
  }
  const parts: string[] = [];
  for (const part of (driveRelative ? relative : `${remainder}/${relative}`).split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return root + parts.join('/');
}

export function normalizedActionDirectory(path: string): string {
  // POSIX paths are case sensitive. Windows drive and UNC paths are not.
  const windows = /^(?:[a-z]:[\\/]|\\\\)/i.test(path);
  const normalized = (windows ? path.replaceAll('\\', '/') : path).replace(/\/+$/, '') || '/';
  return windows ? normalized.toLowerCase() : normalized;
}

export function commonActionSignature(
  action: Pick<CommonAction, 'workingDirectory' | 'command' | 'environment'>,
): string {
  const environment = Object.entries(action.environment ?? {}).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  return JSON.stringify([normalizedActionDirectory(action.workingDirectory), action.command.trim(), environment]);
}

export function commonActionCategory(action: CommonAction): CommonActionCategory {
  return COMMON_ACTION_CATEGORIES.find((item) => item.value === action.category)?.value ?? 'custom';
}

export function commonActionTerminal(
  action: CommonAction,
  terminals: readonly TerminalSession[],
): TerminalSession | undefined {
  return terminals.find(
    (item) => item.id === action.terminalId && item.commonActionId === action.id,
  );
}

/** Keep the first position, but prefer an entry that still controls a live console.
 * Keep its id and terminalId together. Other terminal tabs are never closed or rebound.
 */
export function uniqueCommonActions(actions: CommonAction[], terminals: readonly TerminalSession[]): CommonAction[] {
  if (actions.length < 2) return actions;
  const bySignature = new Map<string, CommonAction>();
  const priority = (action: CommonAction) => {
    const terminal = commonActionTerminal(action, terminals);
    return !terminal ? 0 : isFinishedCommonAction(terminal) ? 1 : 2;
  };
  for (const action of actions) {
    const key = commonActionSignature(action);
    const previous = bySignature.get(key);
    const kept = !previous || priority(action) > priority(previous) ? action : previous;
    // The surviving action owns the console, but either duplicate may have been pinned.
    bySignature.set(key, !kept.pinned && (previous?.pinned || action.pinned)
      ? { ...kept, pinned: true }
      : kept);
  }
  return bySignature.size === actions.length ? actions : [...bySignature.values()];
}

export type CommonActionOperation = 'run' | 'restart' | 'stop';
export interface CommonActionTerminalRequest {
  terminalId: string;
  operation: CommonActionOperation;
}

/** An old console must never control a newer run of the same saved action. */
export function terminalCommonAction(
  terminal: TerminalSession,
  actions: readonly CommonAction[],
): CommonAction | undefined {
  const action = actions.find((item) => item.id === terminal.commonActionId);
  return action && commonActionTerminal(action, [terminal]) ? action : undefined;
}

export type CommonActionState =
  'unstarted' | 'starting' | 'running' | 'completed' | 'failed' | 'stopped' | 'disconnected';
export const COMMON_ACTION_STATUS_LABELS: Record<CommonActionState, string> = {
  unstarted: 'Not started',
  starting: 'Starting',
  running: 'Running',
  completed: 'Completed',
  failed: 'Failed',
  stopped: 'Stopped',
  disconnected: 'Disconnected',
};

const TERMINAL_ACTION_STATES: Record<TerminalStatus, CommonActionState> = {
  STARTING: 'starting',
  RUNNING: 'running',
  THINKING: 'running',
  WAITING_INPUT: 'running',
  WAITING_APPROVAL: 'running',
  RATE_LIMITED: 'running',
  IDLE: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
  STOPPED: 'stopped',
  DISCONNECTED: 'disconnected',
};

export function commonActionState(terminal?: TerminalSession): CommonActionState {
  return terminal ? TERMINAL_ACTION_STATES[terminal.status] : 'unstarted';
}

export function isFinishedCommonAction(
  session: Pick<TerminalSession, 'commonActionId' | 'status'>,
): boolean {
  return (
    !!session.commonActionId &&
    ['COMPLETED', 'FAILED', 'STOPPED', 'DISCONNECTED'].includes(session.status)
  );
}

export function relativeActionDirectory(path: string, projectPath: string): string {
  const root = normalizedActionDirectory(projectPath);
  const directory = normalizedActionDirectory(path);
  if (directory === root) return 'Project root';
  const prefix = root.endsWith('/') ? root : root + '/';
  return directory.startsWith(prefix)
    ? './' + path.replaceAll('\\', '/').replace(/\/+$/, '').slice(prefix.length)
    : path;
}
