import { MAX_ACTION_SUGGESTIONS } from './common-action';

export function recognitionPrompt(
  projectPath: string,
  workspaceId: string,
  requestId: string,
): string {
  return [
    'Inspect this project in read-only mode to identify common development actions. Do not change files, install dependencies, start services, run startup commands or save actions.',
    `Project: ${JSON.stringify(projectPath)}. Read AGENTS.md and README first. Check package.json scripts, packageManager, lockfiles, monorepo workspaces, Cargo.toml, pyproject.toml, Makefile, Compose and backend settings as appropriate. Distinguish root and subproject directories. Only suggest commands supported by files. Never guess scripts, ports or tools.`,
    'Determine the working directory and required environment for each action. Use each subproject directory unless a workspace selector runs from the root. Set workingDirectory to an absolute host path. Expand placeholders such as ~, $PWD and ${workspaceFolder}.',
    'Verify the host OS and actual shell using read-only checks. Do not infer them from saved paths or shell names alone. Use POSIX or Bash syntax on Linux and PowerShell on Windows. Support Windows PowerShell 5.1 without && and check exit codes before chaining commands. Choose the package manager from packageManager and lockfiles. Quote paths with spaces. Do not cd.',
    'Prioritize daily tasks such as development servers, tests, production builds, linting, type checking and formatting checks. Name services separately, e.g. Frontend · Dev server. Exclude publishing, deployment, database deletion, data cleanup and code modification. Do not present sequential steps as independent services.',
    'Check README, inline assignments, cross-env, public Compose environment settings and non-sensitive examples in .env.example or .env.template. Use documented literal strings for environment values including ports. Do not expand shell variables or copy unresolved dynamic expressions. Return environment: {} to inherit the host environment when no extra settings are required. Never invent defaults for NODE_ENV or PORT. Do not read real .env files, credential files or host secrets. List unresolved required variables in description without fake values.',
    'Keep only the launch command in command. Move cd and outer assignments such as export, $env:, set and cross-env into workingDirectory and environment. Preserve the normal script flow. Document any variables overridden inside scripts in description.',
    `Include name (short purpose), command (one executable line), workingDirectory (absolute path), environment (string map or {}), description (source files and settings for command, directory and variables, prerequisites, known service URL and whether persistent or one-off), and category (develop/test/build/quality/tools/custom). Verify workingDirectory and environment for each action. Deduplicate by directory, command and environment. Return at most ${MAX_ACTION_SUGGESTIONS} useful actions or an empty array if unsure.`,
    `If available, call Termexo MCP common_action_propose with workspaceId=${JSON.stringify(workspaceId)}, requestId=${JSON.stringify(requestId)} and actionsJson containing the JSON array as a string. This only displays suggestions. Saving requires user confirmation. Do not invoke execution or terminal creation tools.`,
    'If the MCP tool is unavailable or the request expired or was canceled, return only the same JSON array for the user to import and review in Common actions.',
  ].join('\n');
}
