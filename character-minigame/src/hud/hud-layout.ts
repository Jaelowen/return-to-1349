export type HudVisualMode =
  | 'NONE'
  | 'TITLE'
  | 'LOADING'
  | 'CG_PLAYING'
  | 'CG_ERROR'
  | 'ROAM'
  | 'ENDING_STILL';

export type HudButtonId =
  | 'skip'
  | 'tap-continue'
  | 'retry-video'
  | 'skip-video-error'
  | 'gaze-altar'
  | 'stay-dream'
  | 'reenter-dream'
  | 'return-title'
  | (string & {});

export type HudButtonStyle = 'subtle' | 'ceremonial' | 'text';

export interface HudRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HudButton {
  id: HudButtonId;
  label: string;
  rect: HudRect;
  style: HudButtonStyle;
  hitPad: number;
  ornament?: boolean;
}

export interface HudViewState {
  mode: HudVisualMode;
  loadingTitle: string;
  loadingDetail: string;
  loadingPercent: number;
  showSkip: boolean;
  showTapContinue: boolean;
  cgErrorMessage: string;
  fps: number;
  showAltarPrompt: boolean;
  showReturnTitle: boolean;
  pressedButtonId: HudButtonId | null;
}

export const HUD_COPY = {
  skip: '跳过',
  tapContinue: '轻触继续',
  retryVideo: '重试',
  cgErrorFallback: '影像加载未能完成，可重试或直接跳过',
  gazeAltar: '凝视圣坛',
  stayDream: '留在梦中',
  reenterDream: '再入旧梦',
  returnTitle: '返回标题',
  loadingOpeningTitle: '正在步入 1349 年末的雨夜',
  loadingOpeningDetail: '准备开场影像 · 首次加载将缓存至本地',
  loadingEndingTitle: '浓雾散尽之时',
  loadingEndingDetail: '准备终章影像',
} as const;

export const HUD_THEME = {
  black: '#000000',
  panelBg: 'rgba(8, 9, 11, 0.72)',
  subtleBg: 'rgba(8, 9, 11, 0.56)',
  ceremonialBg: 'rgba(8, 10, 12, 0.78)',
  pressedBg: 'rgba(208, 179, 120, 0.18)',
  goldHex: '#d0b378',
  goldSubtle: 'rgba(208, 179, 120, 0.52)',
  goldCeremonial: 'rgba(208, 179, 120, 0.74)',
  goldInner: 'rgba(208, 179, 120, 0.24)',
  goldPressed: 'rgba(232, 206, 152, 0.96)',
  goldTrack: 'rgba(208, 179, 120, 0.18)',
  textPrimary: '#efe4cc',
  textSecondary: 'rgba(239, 228, 204, 0.64)',
  textMuted: 'rgba(239, 228, 204, 0.44)',
  textReturnTitle: 'rgba(239, 228, 204, 0.52)',
  serifFont: '"Songti SC", "STSong", "Noto Serif SC", Georgia, serif',
  monoFont: 'Menlo, Consolas, monospace',
} as const;

export function createDefaultHudState(): HudViewState {
  return {
    mode: 'NONE',
    loadingTitle: '',
    loadingDetail: '',
    loadingPercent: 0,
    showSkip: false,
    showTapContinue: false,
    cgErrorMessage: HUD_COPY.cgErrorFallback,
    fps: 0,
    showAltarPrompt: false,
    showReturnTitle: false,
    pressedButtonId: null,
  };
}

export function computeEndingLogoRect(
  width: number,
  height: number,
  naturalWidth = 480,
  naturalHeight = 81,
): HudRect {
  const aspect = naturalWidth > 0 && naturalHeight > 0 ? naturalWidth / naturalHeight : 480 / 81;
  const maxW = Math.min(340, Math.max(180, Math.round(width * 0.44)));
  const maxH = Math.min(92, Math.max(36, Math.round(height * 0.22)));
  let drawW = maxW;
  let drawH = Math.round(drawW / aspect);
  if (drawH > maxH) {
    drawH = maxH;
    drawW = Math.round(drawH * aspect);
  }
  const x = Math.round((width - drawW) * 0.5);
  const y = Math.round(height * 0.37 - drawH * 0.5);
  return { x, y, width: drawW, height: drawH };
}

export function computeHudButtons(
  state: Readonly<HudViewState>,
  width: number,
  height: number,
  titleButtons?: ReadonlyArray<HudButton>,
): HudButton[] {
  const w = Math.max(1, width);
  const h = Math.max(1, height);

  if (state.mode === 'TITLE') {
    return titleButtons ? titleButtons.map(b => ({ ...b, rect: { ...b.rect } })) : [];
  }

  if (state.mode === 'CG_PLAYING') {
    const buttons: HudButton[] = [];
    if (state.showSkip) {
      buttons.push({
        id: 'skip',
        label: HUD_COPY.skip,
        rect: { x: 24, y: 20, width: 86, height: 32 },
        style: 'subtle',
        hitPad: 10,
      });
    }
    if (state.showTapContinue) {
      const btnW = 136;
      const btnH = 34;
      buttons.push({
        id: 'tap-continue',
        label: HUD_COPY.tapContinue,
        rect: {
          x: Math.round((w - btnW) * 0.5),
          y: Math.max(72, h - 28 - btnH),
          width: btnW,
          height: btnH,
        },
        style: 'subtle',
        hitPad: 10,
      });
    }
    return buttons;
  }

  if (state.mode === 'CG_ERROR') {
    const btnW = 108;
    const btnH = 36;
    const gap = 20;
    const totalW = btnW * 2 + gap;
    const startX = Math.round((w - totalW) * 0.5);
    const y = Math.round(h * 0.5 + 16);
    return [
      {
        id: 'retry-video',
        label: HUD_COPY.retryVideo,
        rect: { x: startX, y, width: btnW, height: btnH },
        style: 'subtle',
        hitPad: 8,
      },
      {
        id: 'skip-video-error',
        label: HUD_COPY.skip,
        rect: { x: startX + btnW + gap, y, width: btnW, height: btnH },
        style: 'subtle',
        hitPad: 8,
      },
    ];
  }

  if (state.mode === 'ROAM') {
    if (!state.showAltarPrompt) return [];
    const btnW = 156;
    const btnH = 40;
    return [
      {
        id: 'gaze-altar',
        label: HUD_COPY.gazeAltar,
        rect: {
          x: Math.round((w - btnW) * 0.5),
          y: Math.max(72, h - 30 - btnH),
          width: btnW,
          height: btnH,
        },
        style: 'ceremonial',
        hitPad: 10,
        ornament: true,
      },
    ];
  }

  if (state.mode === 'ENDING_STILL') {
    const logo = computeEndingLogoRect(w, h);
    const btnW = 128;
    const btnH = 38;
    const gap = 28;
    const totalW = btnW * 2 + gap;
    const startX = Math.round((w - totalW) * 0.5);
    const y = Math.min(h - btnH - 28, logo.y + logo.height + 44);
    const buttons: HudButton[] = [
      {
        id: 'stay-dream',
        label: HUD_COPY.stayDream,
        rect: { x: startX, y, width: btnW, height: btnH },
        style: 'ceremonial',
        hitPad: 10,
      },
      {
        id: 'reenter-dream',
        label: HUD_COPY.reenterDream,
        rect: { x: startX + btnW + gap, y, width: btnW, height: btnH },
        style: 'ceremonial',
        hitPad: 10,
      },
    ];
    if (state.showReturnTitle) {
      buttons.push({
        id: 'return-title',
        label: HUD_COPY.returnTitle,
        rect: { x: 24, y: 20, width: 92, height: 30 },
        style: 'text',
        hitPad: 10,
      });
    }
    return buttons;
  }

  return [];
}

export function isPointInButton(button: Readonly<HudButton>, clientX: number, clientY: number): boolean {
  const pad = Math.max(0, button.hitPad);
  const { x, y, width, height } = button.rect;
  return (
    clientX >= x - pad &&
    clientX <= x + width + pad &&
    clientY >= y - pad &&
    clientY <= y + height + pad
  );
}

export function hitTestHudButtons(
  buttons: ReadonlyArray<HudButton>,
  clientX: number,
  clientY: number,
): HudButton | null {
  for (let i = buttons.length - 1; i >= 0; i--) {
    if (isPointInButton(buttons[i], clientX, clientY)) {
      return buttons[i];
    }
  }
  return null;
}

export function hudStateSignature(state: Readonly<HudViewState>, width: number, height: number): string {
  const pct = Math.max(0, Math.min(100, Math.round(state.loadingPercent)));
  return [
    state.mode,
    width,
    height,
    state.mode === 'LOADING' ? `${state.loadingTitle}|${pct}` : '',
    state.mode === 'CG_PLAYING' ? `${state.showSkip ? 1 : 0}${state.showTapContinue ? 1 : 0}` : '',
    state.mode === 'CG_ERROR' ? state.cgErrorMessage : '',
    state.mode === 'ROAM' ? `${Math.round(state.fps)}|${state.showAltarPrompt ? 1 : 0}` : '',
    state.mode === 'ENDING_STILL' ? `${state.showReturnTitle ? 1 : 0}` : '',
    state.pressedButtonId ?? '',
  ].join('#');
}
