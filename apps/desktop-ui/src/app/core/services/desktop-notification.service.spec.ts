import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { GlobalTerminalNotice } from '../models/terminal-notifications';
import { DesktopNotificationService, DESKTOP_NOTIFICATION_WINDOW, DESKTOP_NOTIFICATION_DIALOG_FALLBACK } from './desktop-notification.service';

const native = vi.hoisted(() => ({
  invoke: vi.fn(),
  requestUserAttention: vi.fn(),
  permission: vi.fn(),
  message: vi.fn(),
  focusChanged: undefined as ((event: { payload: boolean }) => void) | undefined,
}));

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    requestUserAttention: native.requestUserAttention,
    onFocusChanged: async (callback: typeof native.focusChanged) => {
      native.focusChanged = callback;
      return () => {};
    },
  }),
}));
vi.mock('@tauri-apps/plugin-notification', () => ({
  isPermissionGranted: () => native.permission(),
  requestPermission: async () => 'denied',
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ message: native.message }));

const notice = (
  status: GlobalTerminalNotice['status'],
  terminalId = 'terminal-1',
): GlobalTerminalNotice => ({
  workspaceId: 'workspace-1',
  workspaceName: 'Project',
  terminalId,
  terminalName: 'Agent',
  status,
});

describe('DesktopNotificationService background taskbar attention', () => {
  let service: DesktopNotificationService;

  beforeEach(() => {
    native.invoke.mockReset().mockResolvedValue(undefined);
    native.requestUserAttention.mockReset();
    native.permission.mockReset().mockResolvedValue(true);
    native.message.mockReset().mockResolvedValue(undefined);
    native.focusChanged = undefined;
    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      value: { invoke: native.invoke },
      configurable: true,
    });
    TestBed.configureTestingModule({ providers: [{ provide: DESKTOP_NOTIFICATION_DIALOG_FALLBACK, useValue: false }, { provide: DESKTOP_NOTIFICATION_WINDOW, useValue: {
      requestUserAttention: native.requestUserAttention,
      onFocusChanged: async (callback: typeof native.focusChanged) => { native.focusChanged = callback; return () => {}; },
    } }] });
    service = TestBed.inject(DesktopNotificationService);
  });

  afterEach(() => Reflect.deleteProperty(window, '__TAURI_INTERNALS__'));

  const settle = () => service['attentionQueue'];
  const attentionCalls = () =>
    native.invoke.mock.calls
      .filter(([command]) => command === 'set_taskbar_attention')
      .map(([command, args]) => [command, args]);

  const inBackground = () => {
    native.focusChanged?.({ payload: false });
    service.syncTaskbarAttention([]);
  };

  it('leaves restored notices and activity in the foreground quiet', async () => {
    native.focusChanged?.({ payload: false });
    service.syncTaskbarAttention([notice('WAITING_APPROVAL')]);
    native.focusChanged?.({ payload: true });
    service.syncTaskbarAttention([notice('COMPLETED')]);
    native.focusChanged?.({ payload: false });
    service.syncTaskbarAttention([notice('COMPLETED')]);
    await settle();
    expect(attentionCalls()).toEqual([]);
  });

  it('signals a new completion once, independently of the desktop toast', async () => {
    inBackground();
    const completed = [notice('COMPLETED')];
    service.syncTaskbarAttention(completed);
    await settle();
    await service.notify(completed);
    service.syncTaskbarAttention(completed);
    await settle();
    expect(attentionCalls()).toEqual([['set_taskbar_attention', { active: true }]]);
    expect(native.requestUserAttention).not.toHaveBeenCalled();

    service.syncTaskbarAttention([]);
    await settle();
    expect(attentionCalls().at(-1)).toEqual(['set_taskbar_attention', { active: false }]);
  });

  it('keeps a single request for a batch and cancels when all its entries resolve', async () => {
    inBackground();
    service.syncTaskbarAttention([notice('WAITING_APPROVAL'), notice('COMPLETED', 'terminal-2')]);
    await settle();
    service.syncTaskbarAttention([notice('COMPLETED', 'terminal-2')]);
    await settle();
    expect(attentionCalls()).toHaveLength(1);
    service.syncTaskbarAttention([]);
    await settle();
    expect(attentionCalls().at(-1)).toEqual(['set_taskbar_attention', { active: false }]);
  });

  it('stops on focus and does not restart when the same notices are still pending', async () => {
    inBackground();
    const waiting = [notice('WAITING_INPUT')];
    service.syncTaskbarAttention(waiting);
    await settle();
    native.focusChanged?.({ payload: true });
    await settle();
    expect(attentionCalls().map(([, args]) => args)).toEqual([{ active: true }, { active: false }]);
    native.focusChanged?.({ payload: false });
    service.syncTaskbarAttention(waiting);
    await settle();
    expect(attentionCalls()).toHaveLength(2);
    service.syncTaskbarAttention([{ ...waiting[0], occurrence: 2 }]);
    await settle();
    expect(attentionCalls().map(([, args]) => args)).toEqual([
      { active: true }, { active: false }, { active: true },
    ]);
  });

  it('opening Work Center silences the batch without clearing pending approvals', async () => {
    inBackground();
    const waiting = Object.freeze([Object.freeze(notice('WAITING_APPROVAL'))]);
    service.syncTaskbarAttention(waiting);
    await settle();
    service.syncTaskbarAttention(waiting, true);
    await settle();
    const updated = [...waiting, notice('FAILED', 'other')];
    service.syncTaskbarAttention(updated, true);
    service.syncTaskbarAttention(updated, false);
    await settle();
    expect(waiting[0].status).toBe('WAITING_APPROVAL');
    expect(attentionCalls().map(([, args]) => args)).toEqual([{ active: true }, { active: false }]);
    service.syncTaskbarAttention([...updated, notice('COMPLETED', 'new')]);
    await settle();
    expect(attentionCalls().at(-1)).toEqual(['set_taskbar_attention', { active: true }]);
  });

  it('serializes a quick confirmation after a pending start request', async () => {
    inBackground();
    let finish!: () => void;
    native.invoke.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    service.syncTaskbarAttention([notice('WAITING_APPROVAL')]);
    service.syncTaskbarAttention([]);
    await Promise.resolve();
    expect(attentionCalls()).toEqual([['set_taskbar_attention', { active: true }]]);
    finish();
    await settle();
    expect(attentionCalls().at(-1)).toEqual(['set_taskbar_attention', { active: false }]);
  });

  it('retries a failed native request when the pending notices are synchronized again', async () => {
    inBackground();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    native.invoke.mockRejectedValueOnce(new Error('Window temporarily unavailable'));
    service.syncTaskbarAttention([notice('COMPLETED')]);
    await settle();
    service.syncTaskbarAttention([notice('COMPLETED')]);
    await settle();
    expect(attentionCalls()).toHaveLength(2);
    warning.mockRestore();
  });

  it('does not control the desktop taskbar from a remote or preview browser', async () => {
    TestBed.resetTestingModule();
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    TestBed.configureTestingModule({});
    service = TestBed.inject(DesktopNotificationService);
    service.syncTaskbarAttention([notice('COMPLETED')]);
    await settle();
    expect(native.invoke).not.toHaveBeenCalled();
  });

  it('keeps Unix notification delivery failures nonmodal', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    native.invoke.mockRejectedValueOnce(new Error('No session notification daemon'));
    await service.notify([notice('FAILED')]);
    expect(native.message).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalled();
    warning.mockRestore();
  });

  it('does not open a Unix dialog when desktop notification permission is denied', async () => {
    native.permission.mockResolvedValue(false);
    await service.notify([notice('COMPLETED')]);
    expect(native.message).not.toHaveBeenCalled();
    expect(native.invoke).not.toHaveBeenCalled();
  });
});
