import { NgTemplateOutlet } from '@angular/common';
import { AppIconService } from '../core/services/app-icon.service';
import { afterRenderEffect, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { registerTranslations } from '../core/i18n/i18n.service';
import '../core/i18n/top-bar.i18n';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { createAppThemePalette, DEFAULT_THEME, THEME_IDS } from '../core/models/theme-palette';
import {
  AppearancePreferencesService,
  SYSTEM_UI_FONT,
  UI_FONT_SIZES,
} from '../core/services/appearance-preferences.service';
import { isTauriRuntime } from '../core/services/tauri-runtime';
import { ModalFocusDirective } from '../shared/modal-focus.directive';
import { IconComponent } from '../shared/icon/icon';
import { TOP_BAR_ITEMS, TopBarService } from '../core/services/top-bar.service';
import { TerminalFontService } from '../terminal/terminal-font.service';

registerTranslations({
  en: {
    'appearance.theme': 'Color theme',
    'appearance.tide': 'Tide',
    'appearance.amber': 'Amber',
    'appearance.iris': 'Iris',
    'appearance.pine': 'Pine',
    'appearance.black': 'Black',
    'appearance.default': 'Default',
    'appearance.workspaceAccent': 'Use custom workspace accent colors',
    'appearance.title': 'Appearance',
    'appearance.search': 'motion animation fast speed transitions notifications smooth appearance interface font text size typography theme color palette icon logo red crimson lime blue transparent white silver legacy circle square black night dark top bar buttons collapse',
    'appearance.family': 'Interface font',
    'appearance.defaultFont': 'Termexo default',
    'appearance.systemFont': 'System font',
    'appearance.installedFonts': 'Installed fonts',
    'appearance.size': 'Interface text size',
    'appearance.preview': 'Preview',
    'appearance.sample': 'Open the terminal to review the request.',
    'appearance.reset': 'Restore defaults',
    'appearance.terminalHint':
      'Use the terminal toolbar to change the font and size of terminal text.',
  },
  es: {
    'appearance.theme': 'Tema de color',
    'appearance.tide': 'Marea',
    'appearance.amber': 'Ámbar',
    'appearance.iris': 'Iris',
    'appearance.pine': 'Pino',
    'appearance.default': 'Por defecto',
    'appearance.workspaceAccent': 'Usar los colores personalizados del espacio de trabajo',
    'appearance.title': 'Apariencia',
    'appearance.search': 'apariencia interfaz fuente tipografía tamaño texto tema color paleta',
    'appearance.family': 'Fuente de la interfaz',
    'appearance.defaultFont': 'Predeterminada de Termexo',
    'appearance.systemFont': 'Fuente del sistema',
    'appearance.installedFonts': 'Fuentes instaladas',
    'appearance.size': 'Tamaño del texto',
    'appearance.preview': 'Vista previa',
    'appearance.sample': 'Abre la terminal para revisar la solicitud.',
    'appearance.reset': 'Restaurar valores predeterminados',
    'appearance.terminalHint':
      'Cambia la fuente y el tamaño del texto de la terminal desde su barra de herramientas.',
  },
  fr: {
    'appearance.theme': 'Thème de couleurs',
    'appearance.tide': 'Marée',
    'appearance.amber': 'Ambre',
    'appearance.iris': 'Iris',
    'appearance.pine': 'Pin',
    'appearance.default': 'Par défaut',
    'appearance.workspaceAccent': 'Utiliser les couleurs personnalisées de l’espace de travail',
    'appearance.title': 'Apparence',
    'appearance.search':
      'apparence interface police typographie taille texte thème couleur palette',
    'appearance.family': 'Police de l’interface',
    'appearance.defaultFont': 'Police par défaut de Termexo',
    'appearance.systemFont': 'Police du système',
    'appearance.installedFonts': 'Polices installées',
    'appearance.size': 'Taille du texte',
    'appearance.preview': 'Aperçu',
    'appearance.sample': 'Ouvrez le terminal pour examiner la demande.',
    'appearance.reset': 'Rétablir les valeurs par défaut',
    'appearance.terminalHint':
      'Modifiez la police et la taille du texte du terminal dans sa barre d’outils.',
  },
  de: {
    'appearance.theme': 'Farbschema',
    'appearance.tide': 'Gezeiten',
    'appearance.amber': 'Bernstein',
    'appearance.iris': 'Iris',
    'appearance.pine': 'Kiefer',
    'appearance.default': 'Standard',
    'appearance.workspaceAccent': 'Eigene Akzentfarben der Arbeitsbereiche verwenden',
    'appearance.title': 'Darstellung',
    'appearance.search':
      'darstellung oberfläche schrift schriftart schriftgröße text farbschema thema farbe',
    'appearance.family': 'Schriftart der Oberfläche',
    'appearance.defaultFont': 'Termexo-Standardschrift',
    'appearance.systemFont': 'Systemschrift',
    'appearance.installedFonts': 'Installierte Schriften',
    'appearance.size': 'Schriftgröße der Oberfläche',
    'appearance.preview': 'Vorschau',
    'appearance.sample': 'Öffne das Terminal, um die Anfrage zu prüfen.',
    'appearance.reset': 'Standard wiederherstellen',
    'appearance.terminalHint':
      'Schriftart und Schriftgröße des Terminaltexts lassen sich in der Terminal-Werkzeugleiste ändern.',
  },
  ja: {
    'appearance.theme': 'カラーテーマ',
    'appearance.tide': '潮汐',
    'appearance.amber': '琥珀',
    'appearance.iris': '菖蒲',
    'appearance.pine': '松林',
    'appearance.default': '既定',
    'appearance.workspaceAccent': 'ワークスペースのカスタムアクセント色を使う',
    'appearance.title': '外観',
    'appearance.search': '外観 表示 フォント 文字 サイズ テーマ 色 配色',
    'appearance.family': '画面のフォント',
    'appearance.defaultFont': 'Termexo の既定',
    'appearance.systemFont': 'システムフォント',
    'appearance.installedFonts': 'インストール済みのフォント',
    'appearance.size': '画面の文字サイズ',
    'appearance.preview': 'プレビュー',
    'appearance.sample': 'ターミナルを開いてリクエストを確認します。',
    'appearance.reset': '既定に戻す',
    'appearance.terminalHint':
      'ターミナル内のフォントと文字サイズは、ターミナルのツールバーで変更できます。',
  },
  ko: {
    'appearance.theme': '색상 테마',
    'appearance.tide': '밀물',
    'appearance.amber': '호박',
    'appearance.iris': '붓꽃',
    'appearance.pine': '솔숲',
    'appearance.default': '기본',
    'appearance.workspaceAccent': '작업 공간의 사용자 지정 강조색 사용',
    'appearance.title': '모양',
    'appearance.search': '모양 화면 글꼴 폰트 글자 크기 테마 색상 팔레트',
    'appearance.family': '화면 글꼴',
    'appearance.defaultFont': 'Termexo 기본값',
    'appearance.systemFont': '시스템 글꼴',
    'appearance.installedFonts': '설치된 글꼴',
    'appearance.size': '화면 글자 크기',
    'appearance.preview': '미리보기',
    'appearance.sample': '터미널을 열어 요청을 검토하세요.',
    'appearance.reset': '기본값 복원',
    'appearance.terminalHint':
      '터미널 도구 모음에서 터미널의 글꼴과 글자 크기를 변경할 수 있습니다.',
  },
});

@Component({
  selector: 'app-appearance-panel',
  imports: [FormsModule, IconComponent, ModalFocusDirective, NgTemplateOutlet, TranslatePipe],
  template: `
    <section aria-labelledby="appearance-title">
      <header>
        <h3 id="appearance-title">{{ 'appearance.title' | t }}</h3>
        <button type="button" class="btn btn-ghost btn-sm" (click)="preferences.reset(); topBar.reset(); promptForRestart(appIcon.reset())">
          <app-icon name="refresh" [size]="14" />
          {{ 'appearance.reset' | t }}
        </button>
      </header>

      <fieldset class="theme-field motion-field" data-testid="motion-settings">
        <legend>Motion</legend>
        <div class="motion-options">
          @for (option of motionOptions; track option.id) {
            <label class="theme-card motion-option" [class.selected]="preferences.value().motion === option.id">
              <input type="radio" name="motion-mode" [value]="option.id" [attr.aria-label]="option.name"
                [checked]="preferences.value().motion === option.id"
                (change)="preferences.setMotion(option.id); replay()" />
              <app-icon [name]="option.icon" [size]="18" />
              <strong>{{ option.name }}</strong>
              <span class="choice-mark" aria-hidden="true">
                @if (preferences.value().motion === option.id) { <app-icon name="check" [size]="12" /> }
              </span>
              <small>{{ option.description }}</small>
            </label>
          }
        </div>
        @if (preferences.reducedMotion()) {
          <p class="motion-hint">Your system has reduced motion turned on. Transitions are off until that changes.</p>
        } @else if (preferences.animate()) {
          <div class="motion-demo">
            <div class="pace" role="radiogroup" aria-label="Animation speed">
              @for (speed of speeds; track speed.id) {
                <label [class.selected]="preferences.value().pace === speed.id">
                  <input type="radio" name="motion-pace" [value]="speed.id"
                    [checked]="preferences.value().pace === speed.id"
                    (change)="preferences.setPace(speed.id); replay()" />{{ speed.name }}
                </label>
              }
            </div>
            <button type="button" class="btn btn-sm btn-ghost replay" (click)="replay()">
              <app-icon name="play" [size]="13" /> Replay
            </button>
            @for (frame of [previewRun()]; track frame) {
              <div class="motion-preview" aria-hidden="true">
                <i></i><i></i><i></i><i></i>
                <span><app-icon name="check" [size]="11" /></span>
              </div>
            }
          </div>
        }
      </fieldset>

      <fieldset class="theme-field">
        <legend>{{ 'appearance.theme' | t }}</legend>
        <div class="theme-grid">
          @for (option of themes; track option.id) {
            <label
              class="theme-card"
              [class.selected]="preferences.theme() === option.id"
              [style.--sample-accent]="option.palette.accent"
              [style.--sample-paper]="option.palette.surfaceInset"
              [style.--sample-chrome]="option.palette.surfaceRaised"
              [style.--sample-text]="option.palette.text"
            >
              <input
                type="radio"
                name="ui-theme"
                [value]="option.id"
                [checked]="preferences.theme() === option.id"
                (change)="preferences.setTheme(option.id)"
              />
              <span class="theme-sample" aria-hidden="true">
                <span class="sample-rail"><i></i><i></i><i></i></span>
                <span class="sample-editor"><i></i><i></i><i></i></span>
              </span>
              <span class="theme-caption">
                <strong>{{ 'appearance.' + option.id | t }}</strong>
                @if (option.id === defaultTheme) {
                  <small>{{ 'appearance.default' | t }}</small>
                }
                <span class="choice-mark" aria-hidden="true">
                  @if (preferences.theme() === option.id) {
                    <app-icon name="check" [size]="12" />
                  }
                </span>
              </span>
            </label>
          }
        </div>
        <label class="workspace-accent">
          <input
            type="checkbox"
            [checked]="preferences.useWorkspaceAccent()"
            (change)="preferences.setUseWorkspaceAccent($any($event.target).checked)"
          />
          {{ 'appearance.workspaceAccent' | t }}
        </label>
      </fieldset>

      @if (appIcon.available) {
        <fieldset class="theme-field icon-picker" [disabled]="appIcon.busy()" data-testid="icon-colors">
          <legend>Icon color</legend>
          <ng-template #iconGrid let-icons>
            <div class="icon-grid">
              @for (icon of icons; track icon.id) {
                <label class="theme-card" [class.selected]="appIcon.selected() === icon.id">
                  <input type="radio" name="app-icon" [value]="icon.id"
                    [attr.aria-label]="appIcon.label(icon.id)"
                    [checked]="appIcon.selected() === icon.id" (change)="promptForRestart(appIcon.select(icon.id))" />
                  <img [src]="appIcon.path(icon.id)" width="40" height="40" alt="" />
                  <span>{{ icon.color }}</span>
                  @if (appIcon.selected() === icon.id) {
                    <app-icon name="check" [size]="13" />
                  }
                </label>
              }
            </div>
          </ng-template>
          <ng-container *ngTemplateOutlet="iconGrid; context: { $implicit: appIcon.icons }" />
          <details class="legacy-icons" [open]="appIcon.legacySelected()">
            <summary>Legacy <span>Silver icons</span></summary>
            @for (group of appIcon.legacyGroups; track group.shape) {
              <div class="icon-shape">{{ group.shape }}</div>
              <ng-container *ngTemplateOutlet="iconGrid; context: { $implicit: group.icons }" />
            }
          </details>
          <div class="icon-note">
            <span role="status">
              @if (appIcon.pending()) {
                {{ appIcon.label(appIcon.selected()) }} saved. {{ appIcon.desktop ? 'Exit and reopen Terminex' : 'Reload the page' }} to apply it.
              } @else {
                {{ appIcon.label(appIcon.active()) }} is active. Changes take effect after restart.
              }
            </span>
            @if (appIcon.desktop) {
              <button type="button" class="btn btn-sm btn-ghost" (click)="appIcon.showPack()">
                Open icon folder
              </button>
            }
          </div>
          @if (appIcon.error()) {
            <p role="alert">{{ appIcon.error() }}</p>
          }
        </fieldset>
      }

      @if (showRestartPrompt()) {
        <dialog #iconRestart appModal class="icon-restart" role="alertdialog"
          aria-labelledby="icon-restart-title" aria-describedby="icon-restart-message"
          (dismissModal)="showRestartPrompt.set(false)" (cancel)="showRestartPrompt.set(false)">
          <div class="restart-heading">
            <img [src]="appIcon.path(appIcon.selected())" alt="" width="44" height="44" />
            <h3 id="icon-restart-title">{{ appIcon.desktop ? 'Restart Terminex' : 'Reload the page' }}</h3>
          </div>
          <p id="icon-restart-message">
            <strong>{{ appIcon.label(appIcon.selected()) }}</strong> is saved.
            @if (appIcon.desktop) {
              Fully exit Terminex and reopen it for the new icon to take effect.
              Closing to the tray keeps Terminex running.
            } @else {
              Reload the page for the new icon to take effect.
            }
          </p>
          <button type="button" class="btn btn-primary btn-sm" autofocus
            (click)="showRestartPrompt.set(false)">Got it</button>
        </dialog>
      }

      <fieldset class="theme-field top-bar-field" data-testid="top-bar-settings">
        <legend>{{ 'topBar.title' | t }}</legend>
        <label class="workspace-accent">
          <input
            type="checkbox"
            data-testid="top-bar-collapsed"
            [checked]="topBar.collapsed()"
            (change)="topBar.setCollapsed($any($event.target).checked)"
          />
          {{ 'topBar.collapsed' | t }}
        </label>
        <p id="top-bar-keep">{{ 'topBar.keep' | t }}</p>
        <div class="top-bar-items" role="group" aria-labelledby="top-bar-keep">
          @for (item of topBarItems; track item) {
            <label class="workspace-accent">
              <input
                type="checkbox"
                [attr.data-top-bar-item]="item"
                [checked]="topBar.keeps(item)"
                (change)="topBar.setKept(item, $any($event.target).checked)"
              />
              {{ 'topBar.' + item | t }}
            </label>
          }
        </div>
      </fieldset>

      <div class="font-fields">
        <label>
          <span>{{ 'appearance.family' | t }}</span>
          <select
            class="select"
            [ngModel]="preferences.value().family"
            (ngModelChange)="preferences.setFamily($event)"
          >
            <option [ngValue]="null">{{ 'appearance.defaultFont' | t }}</option>
            <option [ngValue]="systemFont">{{ 'appearance.systemFont' | t }}</option>
            @if (installedFonts().length) {
              <optgroup [label]="'appearance.installedFonts' | t">
                @for (name of installedFonts(); track name) {
                  <option [ngValue]="name">{{ name }}</option>
                }
              </optgroup>
            }
          </select>
        </label>
        <fieldset>
          <legend>{{ 'appearance.size' | t }}</legend>
          <div class="font-sizes">
            @for (size of sizes; track size) {
              <label [class.selected]="preferences.value().size === size">
                <input
                  type="radio"
                  name="ui-font-size"
                  [checked]="preferences.value().size === size"
                  (change)="preferences.setSize(size)"
                />
                <span>{{ size }} px</span>
              </label>
            }
          </div>
        </fieldset>
      </div>

      <figure>
        <figcaption>{{ 'appearance.preview' | t }}</figcaption>
        <div class="preview-content">
          <span class="preview-icon"><app-icon name="terminal" [size]="17" /></span>
          <div class="preview-text">
            <div class="preview-title">
              <strong>Claude Code</strong>
              <span class="preview-status">{{ 'notice.waitingApproval' | t }}</span>
            </div>
            <p>{{ 'appearance.sample' | t }}</p>
          </div>
        </div>
      </figure>
      <p class="terminal-hint">{{ 'appearance.terminalHint' | t }}</p>
    </section>
  `,
  styleUrl: './appearance-panel.scss',
})
export class AppearancePanelComponent {
  protected readonly preferences = inject(AppearancePreferencesService);
  protected readonly motionOptions = [
    { id: 'animation', name: 'Animation', icon: 'sparkles',
      description: 'Ease panes, menus and alerts into view. Terminals start immediately.' },
    { id: 'fast', name: 'Fast', icon: 'zap',
      description: 'Show panes, menus and alerts instantly with no decorative motion.' },
  ] as const;
  protected readonly speeds = [
    { id: 'snappy', name: 'Snappy' }, { id: 'balanced', name: 'Balanced' }, { id: 'gentle', name: 'Gentle' },
  ] as const;
  protected readonly previewRun = signal(0);
  protected replay(): void {
    this.previewRun.update(value => value + 1);
  }
  protected readonly appIcon = inject(AppIconService);
  protected readonly showRestartPrompt = signal(false);
  private readonly iconRestart = viewChild<ElementRef<HTMLDialogElement>>('iconRestart');
  protected readonly topBar = inject(TopBarService);
  protected readonly topBarItems = TOP_BAR_ITEMS;
  protected readonly defaultTheme = DEFAULT_THEME;
  protected readonly themes = THEME_IDS.map((id) => ({
    id,
    palette: createAppThemePalette(undefined, id),
  }));
  private readonly fonts = inject(TerminalFontService);
  protected readonly systemFont = SYSTEM_UI_FONT;
  protected readonly sizes = UI_FONT_SIZES;
  protected readonly installedFonts = computed(() => {
    const current = this.preferences.value().family;
    const names = this.fonts
      .fonts()
      .filter((font) => !font.monospaced)
      .map((font) => font.name);
    if (current && current !== SYSTEM_UI_FONT && !names.includes(current)) {
      return [current, ...names];
    }
    return names;
  });

  protected async promptForRestart(saved: Promise<boolean>): Promise<void> {
    if (await saved) this.showRestartPrompt.set(true);
  }

  constructor() {
    afterRenderEffect(() => {
      const dialog = this.iconRestart()?.nativeElement;
      if (dialog && !dialog.open) dialog.showModal();
    });
    if (isTauriRuntime()) {
      void this.fonts.load();
    }
  }
}
