import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'termexo.paneControls';

/** Whether panes show the row with status, approval and model under their name. Hidden by default. */
@Injectable({ providedIn: 'root' })
export class PaneControlsService {
  private readonly state = signal(readShown());
  readonly shown = this.state.asReadonly();

  toggle(): void {
    this.state.update((shown) => !shown);
    try {
      localStorage.setItem(STORAGE_KEY, this.state() ? 'shown' : 'hidden');
    } catch {
      // The choice still holds for this window.
    }
  }
}

function readShown(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'shown';
  } catch {
    return false;
  }
}
