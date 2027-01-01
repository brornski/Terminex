import { afterNextRender, Component, ElementRef, inject, Injector, input, output, signal, viewChild } from '@angular/core';

import '../core/i18n/conversation-label.i18n';
import { TranslatePipe } from '../core/i18n/translate.pipe';

/**
 * Offers a name for a pane. It lies over the terminal instead of pushing it down, because a resize
 * makes the agent redraw, and it never takes the keyboard unless Edit was chosen.
 */
@Component({
  selector: 'app-name-suggestion-bar',
  imports: [TranslatePipe],
  host: { role: 'status', '(mousedown)': '$event.stopPropagation()' },
  template: `
    @if (editing()) {
      <input
        #editor
        type="text"
        maxlength="60"
        [value]="name()"
        [attr.aria-label]="'paneName.input' | t"
        (keydown.enter)="$event.preventDefault(); edited.emit(editor.value)"
        (keydown.escape)="$event.stopPropagation(); editing.set(false); left.emit()"
      />
      <button type="button" class="yes" (click)="edited.emit(editor.value)">
        {{ 'paneName.save' | t }}
      </button>
    } @else {
      <span class="question">{{ 'paneName.suggestion' | t: { name: name() } }}</span>
      <!-- Pressing a button must not pull the keyboard out of the terminal. -->
      <span class="answers" (mousedown)="$event.preventDefault()">
        <button type="button" class="yes" (click)="accepted.emit()">{{ 'paneName.yes' | t }}</button>
        <button type="button" (click)="edit()">{{ 'paneName.edit' | t }}</button>
        <button type="button" (click)="declined.emit()">{{ 'paneName.no' | t }}</button>
      </span>
    }
  `,
  styles: `
    :host {
      position: absolute;
      z-index: 6;
      inset: 0 0 auto;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 5px 8px 5px 12px;
      border-bottom: 1px solid var(--border-strong);
      color: var(--text);
      background: var(--surface-raised);
      box-shadow: 0 6px 16px rgb(0 0 0 / 28%);
      font-size: var(--ui-text-12);
    }
    .question {
      min-width: 0;
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .answers {
      display: flex;
      flex: none;
      gap: 5px;
    }
    button {
      height: 24px;
      min-height: 0;
      padding: 0 10px;
      border: 1px solid var(--border-strong);
      border-radius: 6px;
      color: var(--text);
      background: transparent;
      font: inherit;
      cursor: pointer;
    }
    button:hover {
      background: color-mix(in srgb, var(--text) 10%, transparent);
    }
    button:focus-visible,
    input:focus-visible {
      outline: 1px solid var(--accent);
    }
    .yes {
      border-color: transparent;
      color: var(--surface-0);
      background: var(--text);
      font-weight: 600;
    }
    .yes:hover {
      background: color-mix(in srgb, var(--text) 86%, transparent);
    }
    input {
      min-width: 0;
      flex: 1;
      height: 24px;
      padding: 0 8px;
      border: 1px solid var(--border-strong);
      border-radius: 6px;
      color: var(--text);
      background: var(--surface-inset);
      font: inherit;
    }
  `,
})
export class NameSuggestionBarComponent {
  readonly name = input.required<string>();
  readonly accepted = output<void>();
  readonly edited = output<string>();
  readonly declined = output<void>();
  /** The keyboard is free again. */
  readonly left = output<void>();
  protected readonly editing = signal(false);
  private readonly editor = viewChild<ElementRef<HTMLInputElement>>('editor');
  private readonly injector = inject(Injector);

  protected edit(): void {
    this.editing.set(true);
    afterNextRender(() => {
      this.editor()?.nativeElement.focus();
      this.editor()?.nativeElement.select();
    }, { injector: this.injector });
  }
}
