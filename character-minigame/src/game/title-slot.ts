import type * as THREE from '../helpers/three-setup';
import type { HudButton } from '../hud/hud-layout';
import type { SaveSlotId } from './save-store';
import type { TouchEventType } from './touch-router';

export interface TitleSlotActions {
  startGame: () => void;
  startNewSlot: (slotId: SaveSlotId) => void;
  loadSlot: (slotId: SaveSlotId) => void;
  invalidateHud: () => void;
}

/**
 * Pluggable main title screen slot.
 * Supports optional WebGL2 interactive background rendering and background touch forwarding.
 */
export interface TitleScreenProvider {
  readonly id?: string;
  readonly transparentBackground?: boolean;
  getButtons(width: number, height: number): ReadonlyArray<HudButton>;
  render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    pressedButtonId: string | null,
  ): void;
  onButtonTap(buttonId: string, actions: TitleSlotActions): void;
  onEnter?(actions?: TitleSlotActions): void;
  onLeave?(): void;
  stepFrame?(dtMs: number): void;
  renderBackground?(
    renderer: Pick<
      THREE.WebGLRenderer,
      'setRenderTarget' | 'setClearColor' | 'clear' | 'autoClear' | 'clearDepth' | 'render'
    >,
  ): void;
  handleBackgroundTouch?(type: TouchEventType, clientX: number, clientY: number): void;
  resize?(width: number, height: number): void;
  onHide?(): void;
  onShow?(): void;
  report?(): Record<string, unknown>;
  dispose?(): void;
}

let registeredTitleScreen: TitleScreenProvider | null = null;

export function registerTitleScreen(provider: TitleScreenProvider | null): void {
  registeredTitleScreen = provider;
}

export function getRegisteredTitleScreen(): TitleScreenProvider | null {
  return registeredTitleScreen;
}

export function hasRegisteredTitleScreen(): boolean {
  return registeredTitleScreen !== null;
}
