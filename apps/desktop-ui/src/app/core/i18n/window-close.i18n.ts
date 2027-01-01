import { registerTranslations } from './i18n.service';

registerTranslations({
  en: {
    'windowClose.settings': 'Window behavior',
    'windowClose.search': 'close quit exit minimize system tray background window startup terminal restore performance',
    'windowClose.onStartup': 'Restore terminals on startup',
    'windowClose.batch': 'In batches (default)',
    'windowClose.onDemand': 'On demand',
    'windowClose.batchHint': 'Restore visible terminals first, then start the remaining tabs in the current workspace gradually.',
    'windowClose.onDemandHint': 'Start saved terminals when they become visible. Running terminals stay connected.',
    'windowClose.onClose': 'When closing the main window',
    'windowClose.ask': 'Ask every time',
    'windowClose.background': 'Keep running in background',
    'windowClose.exit': 'Exit Termexo',
    'windowClose.settingsHint': 'The tray menu can reopen or exit Termexo at any time.',
    'windowClose.settingsError': 'Could not load or save the window setting. Try again.',
    'windowClose.title': 'Close Termexo?',
    'windowClose.subtitle': 'Choose what happens to your running tasks.',
    'windowClose.backgroundHint':
      'Keep terminal tasks and services running. The floating widget stays visible when enabled.',
    'windowClose.exitHint': 'Stop terminal tasks and background services, then quit.',
    'windowClose.remember': 'Remember my choice',
    'windowClose.rememberHint': 'Change this anytime in Settings → Window behavior.',
    'windowClose.error': 'Could not apply your choice. Try again or cancel.',
  },
});
