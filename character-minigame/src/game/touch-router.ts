import type { Finger } from '../roam/roam-input';
import type { MinigameTouchPayload } from '../roam/roam-stage';
import {
  hitTestHudButtons,
  isPointInButton,
  type HudButton,
  type HudButtonId,
} from '../hud/hud-layout';

export type TouchEventType = 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel';

export interface TouchRouterCallbacks {
  getButtons: () => ReadonlyArray<HudButton>;
  isInputBlocked: () => boolean;
  canForwardToRoam: () => boolean;
  onButtonPressChange: (buttonId: HudButtonId | null) => void;
  onButtonTap: (buttonId: HudButtonId) => void;
  onBackgroundTap?: (clientX: number, clientY: number) => void;
  onBackgroundTouch?: (type: TouchEventType, clientX: number, clientY: number) => void;
  onRoamTouch: (type: TouchEventType, payload: MinigameTouchPayload) => void;
}

function touchCoords(t: Finger): { x: number; y: number } {
  return {
    x: t.clientX ?? t.pageX ?? t.x ?? 0,
    y: t.clientY ?? t.pageY ?? t.y ?? 0,
  };
}

/**
 * Global anti-penetration touch router for WeChat Minigame.
 * - Tests active HUD buttons first in logical coordinates.
 * - Any `fingerId` that hits a HUD button is captured for its ENTIRE gesture lifecycle
 *   (`touchstart` -> `touchmove` -> `touchend`/`touchcancel`) and NEVER leaks to 3D ROAM controls.
 * - Uncaptured fingers pass cleanly to `RoamStage` only when ROAM is active and interactive.
 */
export class TouchRouter {
  private readonly cb: TouchRouterCallbacks;
  private readonly captured = new Map<number, HudButtonId>();
  private activePressedId: HudButtonId | null = null;
  private synthIdCounter = -1;

  constructor(callbacks: TouchRouterCallbacks) {
    this.cb = callbacks;
  }

  get capturedCount(): number {
    return this.captured.size;
  }

  get pressedButtonId(): HudButtonId | null {
    return this.activePressedId;
  }

  reset(): void {
    this.captured.clear();
    this.setPressed(null);
  }

  private setPressed(id: HudButtonId | null): void {
    if (this.activePressedId === id) return;
    this.activePressedId = id;
    this.cb.onButtonPressChange(id);
  }

  private resolveId(t: Finger): number {
    if (typeof t.identifier === 'number' && Number.isFinite(t.identifier)) {
      return t.identifier;
    }
    return this.synthIdCounter--;
  }

  handle(type: TouchEventType, payload: MinigameTouchPayload): void {
    if (this.cb.isInputBlocked()) {
      if (this.captured.size > 0 || this.activePressedId !== null) {
        this.reset();
      }
      return;
    }

    const buttons = this.cb.getButtons();
    const changed = Array.from(payload.changedTouches ?? []);
    const touches = Array.from(payload.touches ?? []);

    if (type === 'touchstart') {
      const roamChanged: Finger[] = [];

      for (const t of changed) {
        const id = this.resolveId(t);
        const { x, y } = touchCoords(t);
        const hit = hitTestHudButtons(buttons, x, y);
        if (hit) {
          this.captured.set(id, hit.id);
          this.setPressed(hit.id);
        } else {
          if (this.cb.canForwardToRoam()) {
            roamChanged.push(t);
          } else {
            this.cb.onBackgroundTap?.(x, y);
            this.cb.onBackgroundTouch?.('touchstart', x, y);
          }
        }
      }

      if (roamChanged.length > 0 && this.cb.canForwardToRoam()) {
        const roamTouches = touches.filter(
          t => typeof t.identifier !== 'number' || !this.captured.has(t.identifier),
        );
        this.cb.onRoamTouch('touchstart', {
          touches: roamTouches,
          changedTouches: roamChanged,
        });
      }
      return;
    }

    if (type === 'touchmove') {
      const roamChanged: Finger[] = [];

      for (const t of changed) {
        const id = typeof t.identifier === 'number' ? t.identifier : NaN;
        const capturedBtnId = Number.isFinite(id) ? this.captured.get(id) : undefined;
        if (capturedBtnId !== undefined) {
          const btn = buttons.find(b => b.id === capturedBtnId);
          const { x, y } = touchCoords(t);
          if (btn && isPointInButton(btn, x, y)) {
            this.setPressed(capturedBtnId);
          } else if (this.activePressedId === capturedBtnId) {
            this.setPressed(null);
          }
        } else if (this.cb.canForwardToRoam()) {
          roamChanged.push(t);
        } else {
          const { x, y } = touchCoords(t);
          this.cb.onBackgroundTouch?.('touchmove', x, y);
        }
      }

      if (roamChanged.length > 0 && this.cb.canForwardToRoam()) {
        const roamTouches = touches.filter(
          t => typeof t.identifier !== 'number' || !this.captured.has(t.identifier),
        );
        this.cb.onRoamTouch('touchmove', {
          touches: roamTouches,
          changedTouches: roamChanged,
        });
      }
      return;
    }

    // touchend / touchcancel
    const roamChanged: Finger[] = [];
    const tappedButtons: HudButtonId[] = [];

    for (const t of changed) {
      const id = typeof t.identifier === 'number' ? t.identifier : NaN;
      const capturedBtnId = Number.isFinite(id) ? this.captured.get(id) : undefined;
      if (capturedBtnId !== undefined) {
        this.captured.delete(id);
        if (this.activePressedId === capturedBtnId) {
          this.setPressed(null);
        }
        if (type === 'touchend') {
          const btn = buttons.find(b => b.id === capturedBtnId);
          const { x, y } = touchCoords(t);
          if (btn && isPointInButton(btn, x, y)) {
            tappedButtons.push(capturedBtnId);
          }
        }
      } else if (this.cb.canForwardToRoam()) {
        roamChanged.push(t);
      } else {
        const { x, y } = touchCoords(t);
        this.cb.onBackgroundTouch?.(type, x, y);
      }
    }

    if (this.captured.size === 0 && this.activePressedId !== null) {
      this.setPressed(null);
    }

    if (roamChanged.length > 0 && this.cb.canForwardToRoam()) {
      const roamTouches = touches.filter(
        t => typeof t.identifier !== 'number' || !this.captured.has(t.identifier),
      );
      this.cb.onRoamTouch(type, {
        touches: roamTouches,
        changedTouches: roamChanged,
      });
    }

    for (const btnId of tappedButtons) {
      this.cb.onButtonTap(btnId);
    }
  }
}
