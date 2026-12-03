import type { HudButton } from '../hud/hud-layout';

export interface TitleSlotActions {
  startGame: () => void;
}

/**
 * Pluggable main title screen slot.
 * Default state is unregistered (`null`), so cold start skips `TITLE` straight into `OPENING_CG`
 * and `ENDING_STILL` hides the top-left "返回标题" button.
 * Future title screen artwork/copy can register a provider without altering GameApp or OverlayHud.
 */
export interface TitleScreenProvider {
  readonly id?: string;
  getButtons(width: number, height: number): ReadonlyArray<HudButton>;
  render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    pressedButtonId: string | null,
  ): void;
  onButtonTap(buttonId: string, actions: TitleSlotActions): void;
  onEnter?(): void;
  onLeave?(): void;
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
