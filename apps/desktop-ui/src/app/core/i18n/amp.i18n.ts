import { registerTranslations } from './i18n.service';

registerTranslations({
  en: {
    'common.ampNotDetected': 'Amp CLI was not detected.',
    'launch.newAmp': 'New Amp CLI session',
    'launch.detectingAmp': 'Detecting Amp CLI',
    'launch.ampNameExample': 'Example: review recent changes',
    'launch.ampThread': 'Thread',
    'launch.ampNew': 'Start a new thread',
    'launch.ampLast': 'Continue the latest thread in this directory',
    'launch.ampPicker': 'Choose a thread in Amp',
    'launch.ampModel': 'Mode or model (optional)',
    'launch.ampModelPlaceholder': 'Amp default',
    'launch.ampModelHelp': 'Enter a mode such as high or a model in provider/model format.',
    'launch.ampModelLocked': 'Amp keeps the model of the original thread.',
    'launch.ampHelp': 'Sign in through Amp when prompted. Amp controls tool permissions. Press Ctrl+O for commands.',
    'launch.ampLoginRequired':
      'Sign in to Amp in the terminal, then retry. The prompt was not sent.',
    'launch.ampStartFailed': 'Amp could not open the thread. Check the terminal, then retry.',
    'launch.ampExportFailed':
      'Amp could not export the conversation. Check access to this thread and your Amp sign-in, then retry.',
    'launch.ampWaiting': 'Amp needs a selection in the terminal. Complete it, then retry.',
  },
});
