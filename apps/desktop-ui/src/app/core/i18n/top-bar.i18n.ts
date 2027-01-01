import { registerTranslations } from './i18n.service';

/** English only: other languages fall back to it. */
registerTranslations({
  en: {
    'topBar.title': 'Top bar',
    'topBar.collapse': 'Hide extra buttons',
    'topBar.expand': 'Show all buttons',
    'topBar.backToGrid': 'Back to grid',
    'topBar.backToGridHint': 'Show all panes side by side (Shift+Esc)',
    'topBar.collapsed': 'Collapse the top bar',
    'topBar.keep': 'Keep these when it is collapsed',
    'topBar.tabs': 'Terminal tab switcher',
    'topBar.files': 'Project files',
    'topBar.new': 'New terminal',
    'topBar.layout': 'Grid and layout',
    'topBar.tools': 'Terminal tools',
    'topBar.usage': 'Usage',
    'topBar.workCenter': 'Work center',
    'topBar.workStatus': 'Work status panel button',
  },
});
