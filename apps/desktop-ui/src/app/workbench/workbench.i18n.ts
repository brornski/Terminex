import { registerTranslations } from '../core/i18n/i18n.service';

registerTranslations({
  en: {
    'dock.actions': 'Tab actions',
    'dock.pane': 'Pane {number}',
    'dock.move': 'Move to pane',
    'dock.left': 'Split left',
    'dock.right': 'Split right',
    'dock.top': 'Split above',
    'dock.bottom': 'Split below',
    'dock.center': 'Add to this pane',
    'dock.merge': 'Merge all panes',
    'dock.previous': 'Move left',
    'dock.next': 'Move right',
    'dock.maximize': 'Show only this pane',
    'dock.restore': 'Back to grid',
    'dock.resize': 'Resize panes. Double-click to equalize.',
    'dock.popout': 'Open in new window',
    'dock.blocked': 'Could not open a window. Allow pop-ups and try again.',
    'dock.shelve': 'Hide on this device',
    'dock.hidden': 'Hidden on this device. The terminal is still running on the host.',
    'dock.empty': 'All terminals are hidden on this device',
    'dock.reopen': 'Show terminals',
    'dock.terminate': 'End terminal on host…',
    'dock.endConfirm': 'End this terminal on the host? Running commands will stop on every device.',
    'dock.endNow': 'End terminal',
    'dock.close': 'Close tab',
    'dock.tabHint': 'Drag to split or reorder · Double-click to maximize · F2 to rename',
    'dock.newWindow': 'Drop to open a new window',
    'dock.focus': 'Focus the original window',
    'dock.windowUnavailable':
      'This tab is no longer available. Return to the workbench to open another.',
    'dock.localhost':
      'This address points to the host. Allow this development port on the host to preview it.',
  },
});
