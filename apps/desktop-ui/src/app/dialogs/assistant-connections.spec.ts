import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AccountProfile,
  AgentProtocol,
  ModelProfile,
  ModelProfileInput,
} from '../core/models/agent.models';
import { AgentService } from '../core/services/agent.service';
import {
  TerminalGatewayService,
  type TerminalExitEvent,
} from '../core/services/terminal-gateway.service';
import {
  apiProfile,
  connectionDefaults,
  readConnection,
} from '../core/services/assistant-connection';
import { AssistantConnectionsComponent } from './assistant-connections';

vi.mock('@tauri-apps/api/path', () => ({ homeDir: async () => 'test-home' }));

function system(agent: AgentProtocol, authenticated = true): AccountProfile {
  return {
    id: agent + '-system',
    agentType: agent,
    name: agent,
    isDefault: true,
    isSystem: true,
    authenticated,
    diagnostic: authenticated ? 'Signed in through CLI' : 'Signed out',
  };
}

describe('Claude and Codex connections', () => {
  let fixture: ComponentFixture<AssistantConnectionsComponent>;
  let root: HTMLElement;
  let onExit: (event: TerminalExitEvent) => void;
  const profiles = signal<ModelProfile[]>([]);
  const accounts = signal<AccountProfile[]>([]);
  const installed = signal(true);
  const prepare = vi.fn(async (_request: { terminalId: string }) => ({ command: 'test sign-in' }));
  const close = vi.fn(async () => undefined);
  const stop = vi.fn();
  const save = vi.fn(async (input: ModelProfileInput) => {
    const { apiKey, ...data } = input;
    profiles.update((list) => [...list, { ...data, hasCredential: !!apiKey }]);
  });
  const refresh = vi.fn(async () => undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
    installed.set(true);
    profiles.set([]);
    accounts.set([system('claude'), system('codex')]);
    TestBed.configureTestingModule({
      imports: [AssistantConnectionsComponent],
      providers: [
        {
          provide: AgentService,
          useValue: {
            installation: () => ({ healthy: installed(), installed: installed() }),
            codexInstallation: () => ({ healthy: true }),
            detectionStates: () => ({}),
            accountProfiles: accounts,
            modelProfiles: profiles,
            prepareAccountLogin: prepare,
            saveModelProfile: save,
            refreshAccountProfile: refresh,
            deleteModelProfile: async (id: string) =>
              profiles.update((items) => items.filter((item) => item.id !== id)),
          },
        },
        {
          provide: TerminalGatewayService,
          useValue: {
            onExit: async (fn: typeof onExit) => {
              onExit = fn;
              return stop;
            },
            close,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(AssistantConnectionsComponent);
    fixture.componentRef.setInput('storage', 'Windows Credential Manager');
    fixture.detectChanges();
    root = fixture.nativeElement;
  });

  afterEach(() => {
    fixture.destroy();
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    for (const agent of ['claude', 'codex'])
      localStorage.removeItem('terminex.connection.' + agent);
  });

  function click(agent: AgentProtocol, label: string) {
    const buttons = Array.from(
      root.querySelectorAll<HTMLButtonElement>(`[data-connection="${agent}"] button`),
    );
    const button = buttons.find((b) => b.textContent?.trim() === label);
    expect(button?.disabled).toBe(false);
    button!.click();
    fixture.detectChanges();
  }

  it('reuses both local CLI sessions without running login or writing a credential', () => {
    expect(root.querySelectorAll('.ready')).toHaveLength(2);
    expect(root.textContent).toContain('Using CLI sign-in');
    expect(prepare).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('points a new user to the correct installer', () => {
    installed.set(false);
    fixture.detectChanges();
    const install = vi.fn();
    fixture.componentInstance.install.subscribe(install);
    click('claude', 'Install Claude Code');
    expect(install).toHaveBeenCalledWith('claude');
    expect(prepare).not.toHaveBeenCalled();
  });

  it.each(['claude', 'codex'] as const)(
    'keeps the %s API key out of browser storage and switches back without logout',
    async (agent) => {
      click(agent, 'Add API key');
      const field = root.querySelector<HTMLInputElement>('input')!;
      expect(field.type).toBe('password');
      field.value = '  placeholder-input  ';
      click(agent, 'Save and use key');
      expect(field.value).toBe('');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(save).toHaveBeenCalledWith(apiProfile(agent, 'placeholder-input'));
      expect(JSON.stringify(localStorage)).not.toContain('placeholder-input');
      expect(readConnection(agent)).toBe('api');
      expect(connectionDefaults(agent, profiles(), accounts()).usingApi).toBe(true);
      expect(
        connectionDefaults(agent === 'claude' ? 'codex' : 'claude', profiles(), accounts())
          .usingCli,
      ).toBe(true);
      click(agent, 'Use CLI sign-in');
      expect(connectionDefaults(agent, profiles(), accounts()).usingCli).toBe(true);
      expect(profiles()[0].hasCredential).toBe(true);
      expect(prepare).not.toHaveBeenCalled();
    },
  );

  it('closes the key editor when removing a saved key after switching back to the CLI', async () => {
    profiles.set([{ ...apiProfile('claude', ''), hasCredential: true }]);
    fixture.detectChanges();
    click('claude', 'Use API key');
    click('claude', 'Use CLI sign-in');
    click('claude', 'Manage key');
    click('claude', 'Remove key');
    click('claude', 'Confirm removal');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('input')).toBeNull();
    expect(profiles()).toHaveLength(0);
    expect(readConnection('claude')).toBe('cli');
  });

  it('leaves billing unchanged and clears the field on a credential store error', async () => {
    save.mockRejectedValueOnce(new Error('private test failure'));
    click('codex', 'Add API key');
    const field = root.querySelector<HTMLInputElement>('input')!;
    field.value = 'placeholder-input';
    click('codex', 'Save and use key');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(field.value).toBe('');
    expect(root.textContent).toContain('Could not save');
    expect(root.textContent).not.toContain('private test');
    expect(readConnection('codex')).toBe('default');
  });

  it('leaves custom defaults alone until an explicit CLI selection', () => {
    const custom = { ...system('claude'), isSystem: false, id: 'isolated' };
    const list = [custom, { ...system('claude'), isDefault: false }];
    const model = { ...apiProfile('claude', ''), id: 'mine', isDefault: true, hasCredential: true };
    expect(connectionDefaults('claude', [model], list)).toMatchObject({
      modelId: 'mine',
      accountId: 'isolated',
    });
    expect(connectionDefaults('claude', [model], list, 'cli')).toMatchObject({
      modelId: 'official:',
      accountId: 'claude-system',
    });
  });

  it('verifies the correct sign-in terminal before selecting it without a workspace', async () => {
    accounts.set([system('claude', false), system('codex')]);
    fixture.detectChanges();
    // Exercise the login lifecycle without mounting a real terminal in this unit test.
    await fixture.componentInstance['signIn']('claude');
    const id = prepare.mock.calls[0][0].terminalId;
    expect(prepare).toHaveBeenCalledWith({
      terminalId: id,
      accountProfileId: 'claude-system',
      browserLogin: true,
    });
    const event = { terminalId: 'other', runtimeRevision: 0, success: true, exitCode: 0 };
    onExit(event);
    expect(refresh).not.toHaveBeenCalled();
    accounts.set([system('claude'), system('codex')]);
    onExit({ ...event, terminalId: id });
    await vi.waitFor(() => expect(close).toHaveBeenCalledWith(id));
    expect(refresh).toHaveBeenCalledWith('claude-system');
    expect(stop).toHaveBeenCalled();
    expect(readConnection('claude')).toBe('cli');
  });

  it('cancels only its own temporary terminal when settings closes', async () => {
    await fixture.componentInstance['signIn']('codex');
    fixture.destroy();
    expect(stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledWith(prepare.mock.calls[0][0].terminalId);
    expect(readConnection('codex')).toBe('default');
  });
});
