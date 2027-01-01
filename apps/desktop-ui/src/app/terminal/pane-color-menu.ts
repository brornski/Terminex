import { Component, input, output, signal } from '@angular/core';

import '../core/i18n/conversation-label.i18n';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { PANE_COLORS } from '../core/models/conversation-label';
import { AnchoredMenuDirective } from '../shared/anchored-menu.directive';

/** The palette itself, for any menu that offers a pane color. */
@Component({
  selector: 'app-pane-color-swatches',
  imports: [TranslatePipe],
  template: `
    @for (item of colors; track item.id) {
      <button
        type="button"
        role="menuitemradio"
        [attr.aria-checked]="item.value === color()"
        [attr.aria-label]="'paneColor.' + item.id | t"
        [title]="'paneColor.' + item.id | t"
        [style.--swatch]="item.value"
        (click)="picked.emit(item.value)"
      ></button>
    }
    <button
      type="button"
      role="menuitemradio"
      class="none"
      [attr.aria-checked]="!color()"
      [attr.aria-label]="'paneColor.none' | t"
      [title]="'paneColor.none' | t"
      (click)="picked.emit(null)"
    ></button>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(9, 20px);
      gap: 6px;
      padding: 6px;
    }
    button {
      width: 20px;
      height: 20px;
      min-height: 0;
      padding: 0;
      border: 2px solid transparent;
      border-radius: 50%;
      background: var(--swatch) padding-box;
      cursor: pointer;
    }
    button:hover {
      border-color: color-mix(in srgb, var(--text) 45%, transparent);
    }
    button:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 1px;
    }
    button[aria-checked='true'] {
      border-color: var(--text);
    }
    .none {
      background: linear-gradient(
          to bottom right,
          transparent 46%,
          var(--text-secondary) 46% 54%,
          transparent 54%
        )
        padding-box;
      box-shadow: inset 0 0 0 1px var(--border-strong);
    }
  `,
})
export class PaneColorSwatchesComponent {
  readonly color = input<string | null>();
  readonly picked = output<string | null>();
  protected readonly colors = PANE_COLORS;
}

/** The dot at the left of a pane header, and the palette it opens. */
@Component({
  selector: 'app-pane-color-menu',
  imports: [AnchoredMenuDirective, PaneColorSwatchesComponent, TranslatePipe],
  // The header drags the pane and the panel takes focus; neither belongs to a click in here.
  host: { '(mousedown)': '$event.stopPropagation()', '(dblclick)': '$event.stopPropagation()' },
  template: `
    <button
      #dot
      type="button"
      class="dot"
      data-testid="pane-color"
      aria-haspopup="menu"
      [class.colored]="color()"
      [style.--swatch]="color()"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="'paneColor.choose' | t"
      [title]="'paneColor.choose' | t"
      (click)="$event.stopPropagation(); open.set(!open())"
    ></button>
    @if (open()) {
      <div
        class="palette"
        role="menu"
        [attr.aria-label]="'paneColor.choose' | t"
        [appAnchoredMenu]="dot"
        appAnchoredMenuAlign="start"
        (dismissed)="open.set(false)"
      >
        <app-pane-color-swatches [color]="color()" (picked)="choose($event)" />
      </div>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    .dot {
      display: grid;
      width: 18px;
      height: 18px;
      min-height: 0;
      padding: 0;
      place-items: center;
      border: 0;
      border-radius: 5px;
      background: transparent;
      cursor: pointer;
    }
    .dot::before {
      width: 10px;
      height: 10px;
      border: 1.5px solid var(--text-secondary);
      border-radius: 50%;
      content: '';
    }
    .dot.colored::before {
      border-color: transparent;
      background: var(--swatch);
      background-clip: border-box;
    }
    .dot:hover {
      background: color-mix(in srgb, var(--text) 12%, transparent);
    }
    .dot:focus-visible {
      outline: 1px solid var(--accent);
    }
    .palette {
      position: fixed;
      margin: 0;
      padding: 0;
      border: 1px solid var(--border-strong);
      border-radius: 9px;
      background: var(--surface-raised);
      box-shadow: 0 10px 28px rgb(0 0 0 / 34%);
    }
  `,
})
export class PaneColorMenuComponent {
  readonly color = input<string | null>();
  readonly picked = output<string | null>();
  protected readonly open = signal(false);

  protected choose(color: string | null): void {
    this.open.set(false);
    this.picked.emit(color);
  }
}
