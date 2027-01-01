import { registerTranslations } from './i18n.service';

export function registerMcpServerTranslations(): void {
  registerTranslations(MCP_TRANSLATIONS);
}

const MCP_TRANSLATIONS = {
  en: {
    'mcpServer.tab': 'AI control (MCP)',
    'mcpServer.title': 'Let AI control Termexo',
    'mcpServer.description':
      'MCP connects AI to Termexo so it can act on your instructions: open terminals, read output and manage tasks. You can ask in everyday language.',
    'mcpServer.quickStart': 'Start here: connect in 3 steps',
    'mcpServer.stepEnable':
      'Select Enable local MCP server and keep automatic connection checked. Choose permissions, then click Apply and look for Running.',
    'mcpServer.stepLaunch':
      'Launch a new AI terminal in Termexo, such as Claude Code or Codex. Restart an already running AI session to load the connection.',
    'mcpServer.stepAsk':
      'Paste the example below into that AI terminal and press Enter. The AI chooses the tools for you.',
    'mcpServer.keepOpen':
      'Keep Termexo open. AI terminals launched here connect automatically; no address, token or configuration file is needed.',
    'mcpServer.statusHint':
      'Running means Termexo is ready for connections. Verify the AI connection with the example below.',
    'mcpServer.tryTitle': 'Try this first',
    'mcpServer.tryHint': 'Send this in the AI terminal, not in a plain command shell.',
    'mcpServer.firstPrompt':
      'Use Termexo MCP to list my workspaces and terminals, and tell me which are running. Do not change anything yet.',
    'mcpServer.copyPrompt': 'Copy example message',
    'mcpServer.successHint':
      'Connected: the AI calls Termexo tools and returns your actual workspace names and terminal states. Saying “I can do that” alone does not verify a connection.',
    'mcpServer.moreExamples': 'Then ask for what you need',
    'mcpServer.terminalExample':
      '“In the current workspace, open a shell terminal, run git status and tell me the result.” (Terminal access)',
    'mcpServer.taskExample':
      '“Create a Claude Code task called ‘Review project structure’ in the current workspace. Save it without starting it.” (Task access)',
    'mcpServer.settingsExample': '“Set the Termexo terminal font size to 18.” (Settings access)',
    'mcpServer.helpTitle': 'Not working? Check these first',
    'mcpServer.helpConnection':
      'AI cannot find Termexo tools: check Running and automatic connection, then restart the AI session from Termexo. Use an AI terminal, not a plain shell.',
    'mcpServer.helpPermission':
      'AI cannot act: enable the relevant permission here and click Apply. Reconnect the AI to refresh its tools, and respond to tool approval prompts in that AI client.',
    'mcpServer.helpLogin':
      'Login expired: the AI account needs to sign in again. In Claude Code, enter /login and follow the prompts, then resend your message.',
    'mcpServer.helpWaiting':
      'Input sent or task started: ask the AI to read the terminal output or task state to check the result. After a timeout, check state before asking it to retry.',
    'mcpServer.advancedTitle': 'Advanced: connect AI apps outside Termexo / change port',
    'mcpServer.manualHint':
      'Only needed for an AI app started outside Termexo on this PC. Find its MCP settings, merge the matching configuration below, then reconnect. Browser-based cloud AI cannot directly reach this local address.',
    'mcpServer.portHint':
      'Keep the default port unless it is in use. After changing it, click Apply.',
    'mcpServer.globalConfigHint':
      'Automatic connection for Grok and Antigravity adds a Termexo entry to their user MCP configuration. Disabling automatic connection and applying removes that entry.',
    'mcpServer.desktopOnly': 'Manage this connection in the Termexo desktop app.',
    'mcpServer.enabled': 'Enable local MCP server',
    'mcpServer.autoConnectAgents': 'Automatically connect agents started by Termexo',
    'mcpServer.autoConnectHint':
      'Supports Claude Code, Codex, OpenCode, Grok Build and Antigravity.',
    'mcpServer.port': 'Local port',
    'mcpServer.permissions': 'Allow AI to access',
    'mcpServer.terminals':
      'Terminals: list workspaces, open terminals, send commands and read output',
    'mcpServer.tasks': 'Tasks: create, start, stop and resume work',
    'mcpServer.settings': 'Settings: change language, font and existing model/network profiles',
    'mcpServer.accessHint':
      'Terminal and task access can run commands on this computer. Settings access can change your app preferences and model configuration.',
    'mcpServer.apply': 'Apply',
    'mcpServer.running': 'Running',
    'mcpServer.stopped': 'Stopped',
    'mcpServer.endpoint': 'Server URL',
    'mcpServer.token': 'Access token',
    'mcpServer.showToken': 'Show token',
    'mcpServer.hideToken': 'Hide token',
    'mcpServer.rotateToken': 'Regenerate token',
    'mcpServer.rotateHint':
      'Manually configured clients need the new token. Automatically connected agents update on their next request.',
    'mcpServer.config': 'Client connection',
    'mcpServer.configHint':
      'The AI app must support Streamable HTTP MCP. Copy JSON for apps accepting mcpServers JSON, or TOML for Codex config.toml. Copy includes your access token; keep it private. Keep Termexo open.',
    'mcpServer.copyJson': 'Copy JSON configuration',
    'mcpServer.copyCodex': 'Copy TOML configuration',
    'mcpServer.copyToken': 'Copy token',
    'mcpServer.copied': 'Copied',
    'mcpServer.localOnly':
      'This connection is available only on this computer and is independent of remote workbench access.',
    'mcpServer.invalidPort': 'Enter a port between 1 and 65535.',
  },
};
