import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { runtimeMode } from './app/core/services/tauri-runtime';
import { readMailLink } from './app/remote/mail-link';

const windowRole = new URLSearchParams(window.location.search).get('window');

const startup = document.getElementById('terminex-start');

function showStartupError(error: unknown): void {
  console.error(error);
  if (startup) startup.dataset['state'] = 'failed';
}

const mail = runtimeMode() === 'remote' ? readMailLink() : null;
if (mail) {
  startup?.remove();
  import('./app/remote/mail-terminal')
    .then(({ MailTerminalComponent, MAIL_LINK }) =>
      bootstrapApplication(MailTerminalComponent, {
        providers: [{ provide: MAIL_LINK, useValue: mail }],
      }),
    )
    .catch(() => {
      document.body.innerText = 'Terminex · Unable to open this link. Reopen the link in your email.';
    });
} else if (windowRole === 'floating-widget') {
  document.documentElement.classList.add('floating-widget-window');
  import('./app/floating-widget/floating-widget-app')
    .then(({ FloatingWidgetApp }) => bootstrapApplication(FloatingWidgetApp, appConfig))
    .catch((err) => console.error(err));
} else {
  import('./app/app')
    .then(({ App }) => bootstrapApplication(App, appConfig))
    .then(() => startup?.remove())
    .catch(showStartupError);
}
