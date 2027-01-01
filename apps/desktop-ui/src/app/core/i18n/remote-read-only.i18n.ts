import { registerTranslations } from './i18n.service';

registerTranslations({
  en: {
    'remote.linkPermission': 'Link permissions',
    'remote.controlLink': 'Control link',
    'remote.viewingLink': 'Read-only link',
    'remote.viewingLinkHint': 'Read-only viewers can watch terminal output. They cannot type, run commands or change settings. Regenerating the token revokes both links.',
    'remote.viewing': 'Read-only',
    'remote.viewingEmpty': 'No terminals to display. Start a terminal in the desktop app.',
    'remote.workspace': 'Workspace',
  },
  de: {
    'remote.linkPermission': 'Link-Berechtigungen',
    'remote.controlLink': 'Steuerungslink',
    'remote.viewingLink': 'Nur-Lese-Link',
    'remote.viewingLinkHint': 'Betrachter können Terminalausgaben sehen, aber keine Eingaben senden, Befehle ausführen oder Einstellungen ändern. Ein neuer Token macht beide bisherigen Links ungültig.',
    'remote.viewing': 'Nur lesen',
    'remote.viewingEmpty': 'Keine Terminals verfügbar. Starten Sie ein Terminal in der Desktop-App.',
    'remote.workspace': 'Arbeitsbereich',
  },
});
