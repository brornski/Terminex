import { registerTranslations } from './i18n.service';

export function registerAgentInstallTranslations(): void {
  registerTranslations(TRANSLATIONS);
}

const TRANSLATIONS = {
  en: {
    'install.title': 'Install & update agents',
    'install.intro': 'Choose an agent. Termexo checks your computer and handles the installation.',
    'install.select': 'Choose an agent',
    'install.ready': 'Ready to use',
    'install.missing': 'Not installed',
    'install.checkingStatus': 'Detecting…',
    'install.needsRepair': 'Needs attention',
    'install.refresh': 'Detect again',
    'install.latest': 'Install latest version',
    'install.check': 'Check for updates',
    'install.update': 'Update now',
    'install.nativeUpdate': 'Check & update',
    'install.current': 'You’re up to date',
    'install.selectedCurrent': 'This version is already installed',
    'install.version': 'Installed version',
    'install.newVersion': 'Available version',
    'install.defaultHelp': 'We choose the installation method for you. No commands to type.',
    'install.checkHelp': 'Check whether a newer version is available before updating.',
    'install.nativeHelp':
      'The official updater checks for a new version and updates automatically.',
    'install.checking': 'Checking your computer and available version…',
    'install.installing': 'Downloading and installing…',
    'install.background':
      'No automatic timeout. Click Stop anytime to cancel and retry, or close settings while it runs.',
    'install.stop': 'Stop',
    'install.stopping': 'Stopping…',
    'install.stopped': 'Operation stopped',
    'install.stoppedHelp':
      'You stopped this operation. Review the output below and retry whenever you’re ready.',
    'install.outputTitle': 'Execution output',
    'install.outputWaiting': 'Waiting for command output…',
    'install.outputRunning': 'Running',
    'install.outputDone': 'Completed',
    'install.outputFailed': 'Failed',
    'install.outputStopped': 'Stopped',
    'install.copyOutput': 'Copy output',
    'install.copied': 'Copied',
    'install.hideOutput': 'Collapse',
    'install.showOutput': 'Expand',
    'install.success': '{name} is ready',
    'install.next':
      'Close settings, choose New, then select {name} to start. The agent may ask you to sign in.',
    'install.restart': 'Restart any open {name} terminals to use the updated version.',
    'install.failed': 'Couldn’t finish the installation',
    'install.checkFailed': 'Couldn’t check the available version',
    'install.retry': 'Try again',
    'install.network':
      'The download could not reach the server. Check your connection or proxy, then try again.',
    'install.permissions':
      'The files could not be updated. Close this agent’s running terminals and check folder permissions, then try again.',
    'install.genericError':
      'The installation did not finish. Try again, or open the details to see the cause.',
    'install.nodeTitle': 'Install Node.js first',
    'install.nodeHelp':
      'This agent needs Node.js. Install the LTS version with its default options, then come back and detect again.',
    'install.nodeDownload': 'Get Node.js from the official site',
    'install.environment': 'Your computer needs a setup step',
    'install.networkSettings': 'Network settings',
    'install.advanced': 'Advanced options & details',
    'install.auto': 'Automatic (recommended)',
    'install.method': 'Installation method',
    'install.target': 'Version (leave blank for latest)',
    'install.plan': 'Check this configuration',
    'install.repair': 'Repair installation',
    'install.repairHelp': 'Reinstall the selected version if the agent does not work correctly.',
    'install.details': 'Installation details',
    'install.logs': 'Logs',
    'install.error': 'Error details',
    'install.close': 'The installation continues if you close this window.',
    'install.preview': 'Browser preview. Agent installation requires the desktop app.',
  },
};
