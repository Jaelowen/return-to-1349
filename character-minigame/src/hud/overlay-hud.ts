import * as THREE from '../helpers/three-setup';
import type { TitleScreenProvider } from '../game/title-slot';
import {
  HUD_THEME,
  computeEndingLogoRect,
  computeHudButtons,
  createDefaultHudState,
  hudStateSignature,
  type HudButton,
  type HudButtonId,
  type HudRect,
  type HudViewState,
} from './hud-layout';

export interface OffscreenCanvasLike {
  width: number;
  height: number;
  getContext(type: '2d'): CanvasRenderingContext2D | null;
}

export interface LogoImageLike {
  src: string;
  width: number;
  height: number;
  onload?: (() => void) | null;
  onerror?: ((err?: unknown) => void) | null;
}

export interface OverlayHudOptions {
  width: number;
  height: number;
  pixelRatio?: number;
  logoPath?: string;
  createOffscreen2DCanvas?: (width: number, height: number) => OffscreenCanvasLike;
  createLogoImage?: () => LogoImageLike;
}

export interface OverlayHudReport {
  mode: HudViewState['mode'];
  fadeAlpha: number;
  redrawCount: number;
  logoLoaded: boolean;
  hasTopLeftLogoInRoam: false;
  activeButtons: Array<{ id: HudButtonId; label: string; rect: HudRect }>;
  pressedButtonId: HudButtonId | null;
  fps: number;
  showAltarPrompt: boolean;
  showReturnTitle: boolean;
}

function defaultCreateOffscreen2DCanvas(width: number, height: number): OffscreenCanvasLike {
  const rawWx = wx as typeof wx & {
    createOffscreenCanvas?: (opts: { type: '2d'; width: number; height: number }) => WechatMinigame.Canvas;
  };
  const canvas =
    typeof rawWx.createOffscreenCanvas === 'function'
      ? rawWx.createOffscreenCanvas({ type: '2d', width, height })
      : wx.createCanvas();
  canvas.width = width;
  canvas.height = height;
  return canvas as unknown as OffscreenCanvasLike;
}

function defaultCreateLogoImage(): LogoImageLike {
  return wx.createImage() as unknown as LogoImageLike;
}

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function measureSpacedTextWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  spacing: number,
): number {
  const chars = Array.from(text);
  if (chars.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < chars.length; i++) {
    total += ctx.measureText(chars[i]).width;
    if (i < chars.length - 1) total += spacing;
  }
  return total;
}

function drawSpacedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  spacing: number,
): void {
  const chars = Array.from(text);
  if (chars.length === 0) return;
  const totalW = measureSpacedTextWidth(ctx, text, spacing);
  let cursorX = centerX - totalW * 0.5;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    ctx.fillText(ch, cursorX, centerY);
    cursorX += ctx.measureText(ch).width + spacing;
  }
}

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  ctx.fill();
}

/**
 * Unified Phase 4 orthographic HUD rendered from a single secondary offscreen 2D Canvas
 * to a `THREE.CanvasTexture` (`depthTest: false`, `depthWrite: false`, `toneMapped: false`).
 * - Never calls `getContext('2d')` on the main WebGL2 canvas.
 * - Redraws strictly on demand when state or layout changes.
 * - Renders the black fade veil as a zero-redraw orthographic quad above the 2D HUD texture.
 */
export class OverlayHud {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(0, 1, 1, 0, -2, 2);
  private readonly createCanvasFn: (w: number, h: number) => OffscreenCanvasLike;
  private readonly canvas: OffscreenCanvasLike;
  private readonly ctx: CanvasRenderingContext2D | null;
  private texture: THREE.CanvasTexture;
  private readonly hudGeometry: THREE.PlaneGeometry;
  private readonly hudMaterial: THREE.MeshBasicMaterial;
  private readonly hudMesh: THREE.Mesh;

  private readonly fadeGeometry: THREE.PlaneGeometry;
  private readonly fadeMaterial: THREE.MeshBasicMaterial;
  private readonly fadeMesh: THREE.Mesh;

  private width = 1;
  private height = 1;
  private scale = 1;
  private state: HudViewState = createDefaultHudState();
  private titleProvider: TitleScreenProvider | null = null;
  private activeButtons: HudButton[] = [];
  private lastSignature = '';
  private dirty = true;
  private fadeAlpha = 0;
  private redrawCount = 0;
  private disposed = false;

  private logoImage: LogoImageLike | null = null;
  private logoLoaded = false;

  constructor(options: OverlayHudOptions) {
    this.width = Math.max(1, Math.round(options.width));
    this.height = Math.max(1, Math.round(options.height));
    this.scale = Math.max(1, Math.min(options.pixelRatio ?? 1.5, 1.5));
    this.createCanvasFn = options.createOffscreen2DCanvas ?? defaultCreateOffscreen2DCanvas;

    const backingW = Math.max(1, Math.round(this.width * this.scale));
    const backingH = Math.max(1, Math.round(this.height * this.scale));
    this.canvas = this.createCanvasFn(backingW, backingH);
    this.ctx = this.canvas.getContext('2d');

    this.texture = this.createHudTexture();

    this.hudGeometry = new THREE.PlaneGeometry(1, 1);
    this.hudMaterial = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.hudMesh = new THREE.Mesh(this.hudGeometry, this.hudMaterial);
    this.hudMesh.frustumCulled = false;
    this.scene.add(this.hudMesh);

    this.fadeGeometry = new THREE.PlaneGeometry(1, 1);
    this.fadeMaterial = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.fadeMesh = new THREE.Mesh(this.fadeGeometry, this.fadeMaterial);
    this.fadeMesh.frustumCulled = false;
    this.fadeMesh.visible = false;
    this.scene.add(this.fadeMesh);

    this.syncCameraAndQuads();
    this.preloadLogo(options.logoPath ?? 'static/return-to-1349-logo.png', options.createLogoImage);
  }

  private createHudTexture(): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(this.canvas as unknown as HTMLCanvasElement);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  private refreshTextureForUpload(): void {
    const prev = this.texture;
    this.texture = this.createHudTexture();
    this.hudMaterial.map = this.texture;
    this.hudMaterial.needsUpdate = true;
    prev.dispose();
  }

  private preloadLogo(logoPath: string, createLogoImage?: () => LogoImageLike): void {
    try {
      const img = (createLogoImage ?? defaultCreateLogoImage)();
      this.logoImage = img;
      img.onload = () => {
        if (this.disposed) return;
        this.logoLoaded = true;
        if (this.state.mode === 'ENDING_STILL') {
          this.dirty = true;
        }
      };
      img.onerror = () => {
        if (this.disposed) return;
        this.logoLoaded = false;
      };
      img.src = logoPath;
    } catch {
      this.logoImage = null;
      this.logoLoaded = false;
    }
  }

  private syncCameraAndQuads(): void {
    this.camera.left = 0;
    this.camera.right = this.width;
    this.camera.top = this.height;
    this.camera.bottom = 0;
    this.camera.updateProjectionMatrix();

    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    this.hudMesh.position.set(cx, cy, 0);
    this.hudMesh.scale.set(this.width, this.height, 1);

    this.fadeMesh.position.set(cx, cy, 0.5);
    this.fadeMesh.scale.set(this.width, this.height, 1);
  }

  get currentState(): Readonly<HudViewState> {
    return this.state;
  }

  get buttons(): ReadonlyArray<HudButton> {
    return this.activeButtons;
  }

  get currentFadeAlpha(): number {
    return this.fadeAlpha;
  }

  get totalRedraws(): number {
    return this.redrawCount;
  }

  setTitleProvider(provider: TitleScreenProvider | null): void {
    if (this.titleProvider === provider) return;
    this.titleProvider = provider;
    this.refreshButtons();
    if (this.state.mode === 'TITLE') {
      this.dirty = true;
    }
  }

  /** Refresh active title buttons and mark a single on-demand HUD redraw. */
  invalidateTitle(): void {
    if (this.disposed || this.state.mode !== 'TITLE') return;
    this.refreshButtons();
    this.dirty = true;
  }

  setState(patch: Partial<HudViewState>): void {
    if (this.disposed) return;
    const next: HudViewState = {
      ...this.state,
      ...patch,
    };
    const sig = hudStateSignature(next, this.width, this.height);
    const modeChanged = next.mode !== this.state.mode;
    this.state = next;
    if (sig !== this.lastSignature || modeChanged) {
      this.lastSignature = sig;
      this.refreshButtons();
      this.dirty = true;
    }
  }

  setPressedButton(buttonId: HudButtonId | null): void {
    if (this.state.pressedButtonId === buttonId) return;
    this.setState({ pressedButtonId: buttonId });
  }

  setFadeAlpha(alpha: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 0));
    this.fadeAlpha = clamped;
    this.fadeMaterial.opacity = clamped;
    this.fadeMesh.visible = clamped > 0.002;
  }

  resize(width: number, height: number, pixelRatio?: number): void {
    if (this.disposed) return;
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const s = pixelRatio !== undefined ? Math.max(1, Math.min(pixelRatio, 1.5)) : this.scale;
    if (w === this.width && h === this.height && s === this.scale) return;

    this.width = w;
    this.height = h;
    this.scale = s;

    const backingW = Math.max(1, Math.round(this.width * this.scale));
    const backingH = Math.max(1, Math.round(this.height * this.scale));
    this.canvas.width = backingW;
    this.canvas.height = backingH;

    this.syncCameraAndQuads();
    this.lastSignature = hudStateSignature(this.state, this.width, this.height);
    this.refreshButtons();
    this.dirty = true;
  }

  private refreshButtons(): void {
    const titleButtons =
      this.state.mode === 'TITLE' && this.titleProvider
        ? this.titleProvider.getButtons(this.width, this.height)
        : undefined;
    this.activeButtons = computeHudButtons(this.state, this.width, this.height, titleButtons);
  }

  /** Redraw the offscreen 2D canvas only when state or layout is dirty. Returns true if redrawn. */
  redrawIfNeeded(): boolean {
    if (this.disposed || !this.dirty) return false;
    this.dirty = false;
    this.redrawCount++;

    const ctx = this.ctx;
    if (!ctx) return true;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.scale(this.scale, this.scale);

    switch (this.state.mode) {
      case 'NONE':
        break;
      case 'TITLE':
        this.drawTitle(ctx);
        break;
      case 'LOADING':
        this.drawLoading(ctx);
        break;
      case 'CG_PLAYING':
        this.drawButtons(ctx);
        break;
      case 'CG_ERROR':
        this.drawCgError(ctx);
        break;
      case 'ROAM':
        this.drawRoamHud(ctx);
        break;
      case 'ENDING_STILL':
        this.drawEndingStill(ctx);
        break;
    }

    ctx.restore();
    this.refreshTextureForUpload();
    return true;
  }

  private drawTitle(ctx: CanvasRenderingContext2D): void {
    if (!this.titleProvider?.transparentBackground) {
      ctx.fillStyle = HUD_THEME.black;
      ctx.fillRect(0, 0, this.width, this.height);
    }
    if (this.titleProvider) {
      this.titleProvider.render(ctx, this.width, this.height, this.state.pressedButtonId);
    }
  }

  private drawLoading(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = HUD_THEME.black;
    ctx.fillRect(0, 0, this.width, this.height);

    const cx = this.width * 0.5;
    const cy = this.height * 0.48;
    const pct = Math.max(0, Math.min(100, Math.round(this.state.loadingPercent)));

    // Main literary stage title (clean, no noisy subtitle)
    ctx.font = `400 15px ${HUD_THEME.serifFont}`;
    ctx.fillStyle = HUD_THEME.textPrimary;
    drawSpacedText(ctx, this.state.loadingTitle || '正在步入 1349 年末的雨夜', cx, cy - 22, 3);

    // Thin antique gold progress rail (2px)
    const barW = Math.min(320, Math.max(180, Math.round(this.width * 0.46)));
    const barH = 2;
    const barX = Math.round(cx - barW * 0.5);
    const barY = Math.round(cy + 2);

    ctx.fillStyle = HUD_THEME.goldTrack;
    ctx.fillRect(barX, barY, barW, barH);

    const fillW = Math.round((barW * pct) / 100);
    if (fillW > 0) {
      ctx.fillStyle = HUD_THEME.goldHex;
      ctx.fillRect(barX, barY, fillW, barH);
      // Warm gold tip highlight
      ctx.fillStyle = HUD_THEME.textPrimary;
      ctx.fillRect(Math.max(barX, barX + fillW - 3), barY - 0.5, 3, barH + 1);
    }

    // Monospace gold percentage directly below rail
    ctx.font = `400 11px ${HUD_THEME.monoFont}`;
    ctx.fillStyle = 'rgba(208, 179, 120, 0.78)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${pct}%`, cx, cy + 24);
  }

  private drawCgError(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = HUD_THEME.black;
    ctx.fillRect(0, 0, this.width, this.height);

    const cx = this.width * 0.5;
    const textY = Math.round(this.height * 0.5 - 24);
    ctx.font = `400 14px ${HUD_THEME.serifFont}`;
    ctx.fillStyle = HUD_THEME.textPrimary;
    drawSpacedText(ctx, this.state.cgErrorMessage, cx, textY, 1.5);

    this.drawButtons(ctx);
  }

  private drawRoamHud(ctx: CanvasRenderingContext2D): void {
    // Strictly NO top-left logo in ROAM.
    // Bottom-right subtle monospace FPS indicator.
    const fpsValue = Math.max(0, Math.round(this.state.fps));
    if (fpsValue > 0) {
      ctx.font = `400 11px ${HUD_THEME.monoFont}`;
      ctx.fillStyle = HUD_THEME.textMuted;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${fpsValue} FPS`, this.width - 18, this.height - 14);
    }

    this.drawButtons(ctx);
  }

  private drawEndingStill(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = HUD_THEME.black;
    ctx.fillRect(0, 0, this.width, this.height);

    const natW = this.logoLoaded && this.logoImage && this.logoImage.width > 0 ? this.logoImage.width : 480;
    const natH = this.logoLoaded && this.logoImage && this.logoImage.height > 0 ? this.logoImage.height : 81;
    const logoRect = computeEndingLogoRect(this.width, this.height, natW, natH);

    if (this.logoLoaded && this.logoImage) {
      ctx.drawImage(
        this.logoImage as unknown as CanvasImageSource,
        logoRect.x,
        logoRect.y,
        logoRect.width,
        logoRect.height,
      );
    } else {
      ctx.font = `400 32px ${HUD_THEME.serifFont}`;
      ctx.fillStyle = HUD_THEME.textPrimary;
      drawSpacedText(
        ctx,
        'Return to 1349',
        logoRect.x + logoRect.width * 0.5,
        logoRect.y + logoRect.height * 0.5,
        3,
      );
    }

    // Minimalist negative space: no subtitle, only Logo + symmetric buttons (+ optional return-title)
    this.drawButtons(ctx);
  }

  private drawButtons(ctx: CanvasRenderingContext2D): void {
    for (const btn of this.activeButtons) {
      this.drawSingleButton(ctx, btn, this.state.pressedButtonId === btn.id);
    }
  }

  private drawSingleButton(
    ctx: CanvasRenderingContext2D,
    btn: Readonly<HudButton>,
    pressed: boolean,
  ): void {
    const { x, y, width, height } = btn.rect;
    const cx = x + width * 0.5;
    const cy = y + height * 0.5;

    if (btn.style === 'text') {
      ctx.font = `400 12px ${HUD_THEME.serifFont}`;
      ctx.fillStyle = pressed ? HUD_THEME.textPrimary : HUD_THEME.textReturnTitle;
      drawSpacedText(ctx, btn.label, cx, cy, 2);
      return;
    }

    const isCeremonial = btn.style === 'ceremonial';

    // Fill
    strokeRoundedRect(ctx, x, y, width, height, 2);
    ctx.fillStyle = pressed
      ? HUD_THEME.pressedBg
      : isCeremonial
        ? HUD_THEME.ceremonialBg
        : this.state.mode === 'CG_ERROR'
          ? HUD_THEME.panelBg
          : HUD_THEME.subtleBg;
    ctx.fill();

    // Outer hairline border
    ctx.lineWidth = 1;
    ctx.strokeStyle = pressed
      ? HUD_THEME.goldPressed
      : isCeremonial
        ? HUD_THEME.goldCeremonial
        : HUD_THEME.goldSubtle;
    ctx.stroke();

    // Inner hairline frame for ceremonial buttons
    if (isCeremonial) {
      strokeRoundedRect(ctx, x + 3, y + 3, width - 6, height - 6, 1);
      ctx.lineWidth = 1;
      ctx.strokeStyle = pressed ? 'rgba(232, 206, 152, 0.45)' : HUD_THEME.goldInner;
      ctx.stroke();
    }

    // Label
    const fontSize = isCeremonial ? 14 : 12;
    const spacing = isCeremonial ? 3.5 : 2.8;
    ctx.font = `400 ${fontSize}px ${HUD_THEME.serifFont}`;
    ctx.fillStyle = HUD_THEME.textPrimary;
    drawSpacedText(ctx, btn.label, cx, cy + 0.5, spacing);

    // Flanking micro-diamond ornaments for altar prompt
    if (btn.ornament) {
      const labelW = measureSpacedTextWidth(ctx, btn.label, spacing);
      const offset = labelW * 0.5 + 12;
      ctx.fillStyle = pressed ? HUD_THEME.goldPressed : HUD_THEME.goldCeremonial;
      drawDiamond(ctx, cx - offset, cy, 2.5);
      drawDiamond(ctx, cx + offset, cy, 2.5);
    }
  }

  render(renderer: Pick<THREE.WebGLRenderer, 'setRenderTarget' | 'autoClear' | 'clearDepth' | 'render'>): void {
    if (this.disposed) return;
    this.redrawIfNeeded();

    const hasHudContent = this.state.mode !== 'NONE';
    const hasFade = this.fadeAlpha > 0.002;
    if (!hasHudContent && !hasFade) return;

    this.hudMesh.visible = hasHudContent;
    this.fadeMesh.visible = hasFade;

    const prevAutoClear = renderer.autoClear;
    renderer.setRenderTarget(null);
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = prevAutoClear;
  }

  report(): OverlayHudReport {
    return {
      mode: this.state.mode,
      fadeAlpha: +this.fadeAlpha.toFixed(3),
      redrawCount: this.redrawCount,
      logoLoaded: this.logoLoaded,
      hasTopLeftLogoInRoam: false,
      activeButtons: this.activeButtons.map(b => ({
        id: b.id,
        label: b.label,
        rect: { ...b.rect },
      })),
      pressedButtonId: this.state.pressedButtonId,
      fps: Math.round(this.state.fps),
      showAltarPrompt: this.state.showAltarPrompt,
      showReturnTitle: this.state.showReturnTitle,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.logoImage) {
      this.logoImage.onload = null;
      this.logoImage.onerror = null;
      this.logoImage = null;
    }
    this.texture.dispose();
    this.hudMaterial.dispose();
    this.hudGeometry.dispose();
    this.fadeMaterial.dispose();
    this.fadeGeometry.dispose();
    this.scene.clear();
  }
}
