import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { homeDir } from '@tauri-apps/api/path';

import { type AgentProtocol } from '../core/models/agent.models';
import { createId } from '../core/models/identifiers';
import { AGENT_ICONS, AGENT_LABELS, type TerminalSession } from '../core/models/workspace.models';
import { AccountLoginFeedbackService } from '../core/services/account-login-feedback.service';
import { AgentService, agentReadiness } from '../core/services/agent.service';
import {
  apiProfile,
  connectionDefaults,
  readConnection,
  saveConnection,
  type ConnectionChoice,
} from '../core/services/assistant-connection';
import { TerminalGatewayService } from '../core/services/terminal-gateway.service';
import { IconComponent } from '../shared/icon/icon';
import { TerminalPanelComponent } from '../terminal/terminal-panel';

@Component({
  selector: 'app-assistant-connections',
  imports: [IconComponent, TerminalPanelComponent],
  templateUrl: './assistant-connections.html',
  styleUrl: './assistant-connections.scss',
})
export class AssistantConnectionsComponent {
  readonly storage = input.required<string>();
  readonly install = output<AgentProtocol>();
  readonly manageAccounts = output<void>();
  private readonly agents = inject(AgentService);
  private readonly gateway = inject(TerminalGatewayService);
  private readonly feedback = inject(AccountLoginFeedbackService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly choices = signal({
    claude: readConnection('claude'),
    codex: readConnection('codex'),
  });
  protected readonly busy = signal<AgentProtocol | null>(null);
  protected readonly editing = signal<AgentProtocol | null>(null);
  protected readonly removing = signal<AgentProtocol | null>(null);
  protected readonly message = signal('');
  protected readonly problem = signal('');
  protected readonly login = signal<TerminalSession | null>(null);
  private unlisten?: () => void;

  protected readonly rows = computed(() =>
    (['claude', 'codex'] as const).map((agent) => {
      const connection = connectionDefaults(
        agent,
        this.agents.modelProfiles(),
        this.agents.accountProfiles(),
        this.choices()[agent],
      );
      const installation =
        agent === 'claude' ? this.agents.installation() : this.agents.codexInstallation();
      const readiness = agentReadiness(installation, this.agents.detectionStates()[agent]);
      const { system, api, usingApi, usingCli } = connection;
      const checking = readiness === 'checking' || system?.diagnostic.startsWith('Checking');
      const status =
        readiness === 'missing'
          ? 'Install required'
          : readiness === 'error' || readiness === 'unhealthy'
            ? 'Check installation'
            : usingApi
              ? api?.hasCredential
                ? 'API key saved'
                : 'Key missing'
              : checking
                ? 'Checking…'
                : !usingCli
                  ? 'Custom profile'
                  : system?.authenticated
                    ? 'Connected'
                    : 'Not connected';
      return {
        ...connection,
        agent,
        name: AGENT_LABELS[agent],
        icon: AGENT_ICONS[agent],
        vendor: agent === 'claude' ? 'Anthropic' : 'OpenAI',
        subscription: agent === 'claude' ? 'Claude' : 'ChatGPT',
        readiness,
        checking,
        status,
        choice: this.choices()[agent],
        customDefaults:
          system?.isDefault === false ||
          this.agents
            .modelProfiles()
            .some(
              (profile) =>
                profile.isDefault &&
                (agent === 'claude' ? profile.claudeEnabled : profile.codexEnabled) &&
                profile.id !== agent + '-default',
            ),
        ready:
          readiness === 'ready' &&
          (usingApi ? api?.hasCredential : usingCli && system?.authenticated),
      };
    }),
  );

  constructor() {
    this.destroyRef.onDestroy(() => this.closeLogin());
  }

  private begin(agent: AgentProtocol): boolean {
    if (this.busy() || this.login()) return false;
    this.busy.set(agent);
    this.message.set('');
    this.problem.set('');
    this.removing.set(null);
    return true;
  }

  protected edit(agent: AgentProtocol | null): void {
    this.removing.set(null);
    this.message.set('');
    this.problem.set('');
    this.editing.set(agent);
  }

  protected choose(agent: AgentProtocol, choice: ConnectionChoice): void {
    this.edit(null);
    try {
      saveConnection(agent, choice);
      this.choices.update((values) => ({ ...values, [agent]: choice }));
      this.message.set('Preference saved for new ' + AGENT_LABELS[agent] + ' terminals.');
    } catch {
      this.problem.set(
        'Unable to save the preference. Choose the connection when starting a terminal.',
      );
    }
  }

  protected async saveKey(agent: AgentProtocol, field: HTMLInputElement): Promise<void> {
    if (!this.begin(agent)) return;
    const key = field.value.trim();
    field.value = '';
    try {
      if (!key || /\s/.test(key)) {
        this.problem.set('Enter one API key with no spaces.');
        return;
      }
      await this.agents.saveModelProfile(apiProfile(agent, key));
      this.choose(agent, 'api');
      if (!this.problem())
        this.message.set('Key saved. The provider will check it when you use the new terminal.');
    } catch {
      this.problem.set('Could not save the API key. Check ' + this.storage() + ' and try again.');
    } finally {
      this.busy.set(null);
    }
  }

  protected async forgetKey(agent: AgentProtocol): Promise<void> {
    const api = this.row(agent).api;
    if (!api || !this.begin(agent)) return;
    try {
      await this.agents.deleteModelProfile(api.id);
      if (this.choices()[agent] === 'api') this.choose(agent, 'cli');
      else this.edit(null);
      this.message.set(
        'Saved key removed. Running terminals keep their current connection until closed.',
      );
    } catch {
      this.problem.set('Unable to remove the saved API key.');
    } finally {
      this.busy.set(null);
    }
  }

  private row(agent: AgentProtocol) {
    return this.rows().find((item) => item.agent === agent)!;
  }

  protected async refresh(agent: AgentProtocol): Promise<void> {
    if (!this.begin(agent)) return;
    try {
      await this.agents.detectAgent(agent);
      const account = this.row(agent).system;
      if (account) await this.agents.refreshAccountProfile(account.id);
    } catch {
      this.problem.set('Could not check the CLI. Check its installation and try again.');
    } finally {
      this.busy.set(null);
    }
  }

  // A temporary login terminal can run before any workspace exists. It never enters
  // the saved layout, recent sessions or the restore queue.
  protected async signIn(agent: AgentProtocol): Promise<void> {
    const profile = this.row(agent).system;
    if (!profile || !this.begin(agent)) return;
    this.edit(null);
    const id = createId();
    try {
      const workingDirectory = await homeDir();
      if (this.destroyRef.destroyed) return;
      const stop = await this.gateway.onExit((event) => {
        if (event.terminalId === id && this.login()?.id === id)
          void this.verify(agent, id, event.success);
      });
      if (this.destroyRef.destroyed) {
        stop();
        return;
      }
      this.unlisten = stop;
      const launch = await this.agents.prepareAccountLogin({
        terminalId: id,
        accountProfileId: profile.id,
        browserLogin: true,
      });
      if (this.destroyRef.destroyed) return;
      this.feedback.begin(id, profile);
      this.login.set({
        id,
        name: AGENT_LABELS[agent] + ' sign-in',
        agentType: agent,
        accountLogin: true,
        accountProfileId: profile.id,
        command: launch.command,
        workingDirectory,
        shell: '',
        model: 'Sign in',
        branch: '',
        status: 'STARTING',
      });
    } catch {
      this.closeLogin();
      this.problem.set('Unable to start sign-in. Check the CLI installation and try again.');
    } finally {
      this.busy.set(null);
    }
  }

  private async verify(agent: AgentProtocol, id: string, successfulExit: boolean): Promise<void> {
    this.busy.set(agent);
    try {
      await this.agents.refreshAccountProfile(this.login()!.accountProfileId!);
      if (this.login()?.id !== id) return;
      if (this.feedback.confirm(id, !!this.row(agent).system?.authenticated, successfulExit)) {
        this.choose(agent, 'cli');
      } else {
        this.problem.set('The CLI did not confirm sign-in. Refresh the status or try again.');
      }
    } catch {
      this.problem.set('Sign-in ended. Refresh the CLI status to check your connection.');
    } finally {
      if (this.login()?.id === id) this.closeLogin();
      this.busy.set(null);
    }
  }

  protected retry(): void {
    const agent = this.login()?.agentType;
    this.closeLogin();
    if (agent === 'claude' || agent === 'codex') void this.signIn(agent);
  }

  protected closeLogin(failed = false): void {
    this.unlisten?.();
    this.unlisten = undefined;
    const login = this.login();
    this.login.set(null);
    if (login) {
      this.feedback.forget(login.id);
      void this.gateway
        .close(login.id)
        .catch(() => this.problem.set('Could not close the sign-in terminal.'));
    }
    if (failed) this.problem.set('The CLI could not start. Check the installation and try again.');
  }
}
