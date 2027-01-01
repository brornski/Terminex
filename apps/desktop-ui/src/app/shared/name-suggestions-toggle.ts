import { Component, inject } from '@angular/core';

import '../core/i18n/conversation-label.i18n';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { NameSuggestionService } from '../core/services/name-suggestion.service';
import { runtimeMode } from '../core/services/tauri-runtime';
import { IconComponent } from './icon/icon';

@Component({
  selector: 'app-name-suggestions-toggle',
  imports: [IconComponent, TranslatePipe],
  template: `
    <button
      type="button"
      role="switch"
      data-testid="name-suggestions-toggle"
      [attr.aria-checked]="suggestions.enabled()"
      [class.enabled]="suggestions.enabled()"
      [disabled]="!available"
      [title]="'paneName.toggleHint' | t"
      (click)="suggestions.setEnabled(!suggestions.enabled())"
    >
      <app-icon name="edit" [size]="15" />
      <span>{{ 'paneName.toggle' | t }}</span>
      <span class="switch-track" aria-hidden="true"><i></i></span>
    </button>
  `,
  styles: `
    :host { display: block; }
    button { display: flex; width: 100%; align-items: center; gap: 8px; min-height: 36px;
      padding: 0 8px; border: 0; border-radius: 3px; color: var(--text-secondary);
      background: transparent; font-size: var(--ui-text-12); white-space: nowrap; }
    button:hover, button:focus-visible { color: var(--text); background: var(--surface-2); }
    button:disabled { opacity: .5; cursor: not-allowed; }
    .switch-track { display: inline-flex; align-items: center; width: 24px; height: 14px;
      margin-inline-start: auto; padding: 2px; border-radius: 999px; background: var(--text-muted); }
    i { width: 10px; height: 10px; border-radius: 50%; background: var(--surface-0);
      transition: transform .15s; }
    .enabled .switch-track { background: var(--color-success); }
    .enabled i { transform: translateX(10px); }
    @media (prefers-reduced-motion: reduce) { i { transition: none; } }
  `,
})
export class NameSuggestionsToggleComponent {
  protected readonly suggestions = inject(NameSuggestionService);
  protected readonly available = runtimeMode() === 'desktop';
}
