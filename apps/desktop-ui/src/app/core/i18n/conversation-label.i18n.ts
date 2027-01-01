import { registerTranslations, type TranslationBundle } from './i18n.service';

/** English only: other languages fall back to it. */
const CONVERSATION_LABEL_TRANSLATIONS: TranslationBundle = {
  en: {
    'paneColor.choose': 'Pane color',
    'paneColor.none': 'No color',
    'paneColor.red': 'Red',
    'paneColor.orange': 'Orange',
    'paneColor.yellow': 'Yellow',
    'paneColor.green': 'Green',
    'paneColor.teal': 'Teal',
    'paneColor.blue': 'Blue',
    'paneColor.purple': 'Purple',
    'paneColor.pink': 'Pink',
    'paneControls.show': 'Show status, approval and model',
    'paneControls.hide': 'Hide status, approval and model',
    'panePhone.menu': 'Control from phone',
    'panePhone.open': 'Control this conversation from your phone',
    'panePhone.notNow': 'Send or clear what is typed in this pane first, then press the phone button again',
    'usage.unknown': 'Usage is not known yet',
    'usage.window5h': '5-hour limit',
    'usage.window7d': '7-day limit',
    'usage.used': '{percent}% used',
    'usage.noReading': 'No reading yet',
    'usage.resets': 'Resets {day} at {time}',
    'usage.today': 'today',
    'usage.in': 'in {left}',
    'usage.resetPassed': 'Has reset. The new number is on its way.',
    'paneName.suggestion': 'Rename to “{name}”?',
    'paneName.yes': 'Yes',
    'paneName.edit': 'Edit',
    'paneName.no': 'No',
    'paneName.save': 'Save',
    'paneName.input': 'Pane name',
    'paneName.toggle': 'Suggest pane names',
    'paneName.toggleHint':
      'Asks a small Claude model what a conversation is about, then asks you before renaming',
  },
};

registerTranslations(CONVERSATION_LABEL_TRANSLATIONS);
