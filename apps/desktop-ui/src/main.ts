import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { runtimeMode } from './app/core/services/tauri-runtime';
import { readMailLink } from './app/remote/mail-link';

const windowRole = new URLSearchParams(window.location.search).get('window');

const startup = document.getElementById('terminex-start');

// The workspace accepts input immediately. Only the outgoing loading layer fades.
function revealWorkspace(): void {
  if (!startup) return;
  // On a warm Windows launch the workspace can beat the first frame. Skip
  // compositing a full-window splash the user has never seen.
  if (startup.hasAttribute('data-awaiting-paint') ||
      document.documentElement.dataset['motion'] === 'fast' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    startup.remove();
    return;
  }
  const finished = (event: AnimationEvent) => {
    if (event.target === startup && event.animationName === 'terminex-reveal') remove();
  };
  const remove = () => {
    clearTimeout(fallback);
    startup.removeEventListener('animationend', finished);
    startup.removeEventListener('animationcancel', finished);
    startup.remove();
  };
  // A hidden or suspended window may never deliver an animation event.
  const fallback = window.setTimeout(remove, 400);
  startup.addEventListener('animationend', finished);
  startup.addEventListener('animationcancel', finished);
  startup.inert = true;
}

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
    .then(revealWorkspace)
    .catch(showStartupError);
}
