import { DestroyRef, inject, Injectable, InjectionToken } from '@angular/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isPermissionGranted, requestPermission } from '@tauri-apps/plugin-notification';
import { message } from '@tauri-apps/plugin-dialog';

import { createDesktopNotification, globalNoticeKey, GlobalTerminalNotice } from '../models/terminal-notifications';
import { I18nService } from '../i18n/i18n.service';
import { invoke } from './backend-bridge';
import { hasBackend, isTauriRuntime } from './tauri-runtime';

export const DESKTOP_NOTIFICATION_WINDOW = new InjectionToken<ReturnType<typeof getCurrentWindow> | null>('Desktop notification window', {
  providedIn: 'root', factory: () => isTauriRuntime() ? getCurrentWindow() : null,
});

export const DESKTOP_NOTIFICATION_DIALOG_FALLBACK = new InjectionToken<boolean>('Desktop notification dialog fallback', {
  providedIn: 'root', factory: () => /Windows/i.test(navigator.userAgent),
});

@Injectable({ providedIn: 'root' })
export class DesktopNotificationService {
  private readonly i18n = inject(I18nService);
  private readonly appWindow = inject(DESKTOP_NOTIFICATION_WINDOW);
  private readonly dialogFallback = inject(DESKTOP_NOTIFICATION_DIALOG_FALLBACK);
  private permissionPromise?: Promise<boolean>;
  private focused = document.hasFocus();
  private observed: Set<string> | null = null;
  private readonly flashing = new Set<string>();
  private attentionQueue: Promise<void> = Promise.resolve();

  constructor() {
    const appWindow = this.appWindow;
    if (!appWindow) return;
    const unlisten = appWindow.onFocusChanged(({ payload: focused }) => {
      this.focused = focused;
      if (focused) this.stopFlashing();
    }).catch(() => undefined);
    inject(DestroyRef).onDestroy(() => void unlisten.then(dispose => dispose?.()));
  }

  /** A flash points to new background activity. Viewing it never confirms a terminal action. */
  syncTaskbarAttention(notices: readonly GlobalTerminalNotice[], viewing = false): void {
    if (!this.appWindow) return;
    const current = new Set(notices.map(globalNoticeKey));
    const previous = this.observed;
    this.observed = current;
    if (!previous || viewing || this.focused) {
      this.stopFlashing();
      return;
    }

    const fresh = [...current].filter(key => !previous.has(key));
    const wasFlashing = this.flashing.size > 0;
    for (const key of this.flashing) {
      if (!current.has(key)) this.flashing.delete(key);
    }
    if (fresh.length) {
      for (const key of fresh) this.flashing.add(key);
      this.enqueueTaskbarAttention(true, fresh);
    } else if (wasFlashing && !this.flashing.size) {
      this.enqueueTaskbarAttention(false);
    }
  }

  private stopFlashing(): void {
    if (this.flashing.size) {
      this.flashing.clear();
      this.enqueueTaskbarAttention(false);
    }
  }

  private enqueueTaskbarAttention(active: boolean, fresh: string[] = []): void {
    // A focus event can arrive while the native start request is in flight.
    this.attentionQueue = this.attentionQueue
      .then(() => invoke<void>('set_taskbar_attention', { active }))
      .catch((error: unknown) => {
        for (const key of fresh) {
          if (this.flashing.delete(key)) this.observed?.delete(key);
        }
        console.warn('Unable to update taskbar attention', error);
      });
  }

  async notify(notices: readonly GlobalTerminalNotice[]): Promise<void> {
    const notification = createDesktopNotification(notices, (key, params) =>
      this.i18n.t(key, params),
    );
    if (!notification) {
      return;
    }
    const appWindow = this.appWindow;
    if (!appWindow) {
      await this.sendBrowserNotification(notification.title, notification.body);
      return;
    }

    await this.send(notification.title, notification.body);
  }

  /**
   * Raises a desktop notification that does not come from a terminal, such as a published
   * update. No taskbar flash: nothing here blocks the user's work.
   */
  async notifyMessage(title: string, body: string): Promise<void> {
    if (!this.appWindow) {
      await this.sendBrowserNotification(title, body);
      return;
    }
    await this.send(title, body);
  }

  /**
   * Raises the notification through the browser on a device with no native window.
   *
   * A remote client cannot flash a taskbar it does not own, and the Notification API needs the
   * viewer's permission, so this is a best-effort fallback rather than a guaranteed delivery.
   */
  private async sendBrowserNotification(title: string, body: string): Promise<void> {
    if (!hasBackend() || typeof Notification === 'undefined') {
      return;
    }
    try {
      const permission =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission;
      if (permission === 'granted') {
        new Notification(title, { body });
      }
    } catch {
      // Notifications can be blocked outright, for example outside a secure context.
    }
  }

  private async send(title: string, body: string): Promise<void> {
    if (!(await this.ensurePermission())) {
      if (this.dialogFallback) void this.showDialogFallback(title, body);
      return;
    }

    try {
      // Propagate delivery errors so Windows can fall back to the in-app dialog.
      await invoke('show_desktop_notification', { title, body });
    } catch (error) {
      // Unix sessions without a notification daemon retain in-app notices without modal dialogs.
      if (this.dialogFallback) void this.showDialogFallback(title, body);
      else console.warn('Unable to deliver a desktop notification', error);
    }
  }

  /** Fall back to the system dialog if toast delivery fails. */
  private async showDialogFallback(title: string, body: string): Promise<void> {
    try {
      await message(`${title}\n\n${body}`, { title: 'Terminex', kind: 'info' });
    } catch {
      // In-app notices remain available if the dialog also fails.
    }
  }

  private async ensurePermission(): Promise<boolean> {
    // Concurrent notifications share one permission request, but a denial is not cached so
    // that re-enabling notifications in the system settings restores them without a restart.
    const granted = await (this.permissionPromise ??= this.requestNotificationPermission());
    if (!granted) {
      this.permissionPromise = undefined;
    }
    return granted;
  }

  private async requestNotificationPermission(): Promise<boolean> {
    try {
      return (await isPermissionGranted()) || (await requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }
}
