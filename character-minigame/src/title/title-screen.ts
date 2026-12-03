import type * as THREE from '../helpers/three-setup';
import type { HudButton } from '../hud/hud-layout';
import type { LogoImageLike } from '../hud/overlay-hud';
import type { TitleScreenProvider, TitleSlotActions } from '../game/title-slot';
import type { TouchEventType } from '../game/touch-router';
import {
  SaveStore,
  formatSaveTime,
  getSlotProgressSummary,
  getSlotStageLabel,
  type SaveSlotId,
  type SaveSlotRecord,
} from '../game/save-store';
import { TitleAtmosphere, type TitleAtmosphereReport } from './title-atmosphere';
import {
  TITLE_BUTTON_IDS,
  TITLE_COPY,
  TITLE_THEME,
  computeAboutLayout,
  computeArchiveLayout,
  computeHomeLayout,
  computeTitlePageButtons,
  resolveTitleSafeInsets,
  type SafeAreaQueryEnv,
  type TitlePage,
  type TitleSafeInsets,
} from './title-layout';

export interface TitleHostApi {
  vibrateShort?: (opts: { type: 'light'; fail?: () => void }) => void;
  setClipboardData?: (opts: { data: string; success?: () => void; fail?: () => void }) => void;
  showToast?: (opts: { title: string; icon: 'none'; duration: number }) => void;
}

export interface TitleScreenOptions {
  width: number;
  height: number;
  saveStore: SaveStore;
  logoPath?: string;
  createLogoImage?: () => LogoImageLike;
  createAtmosphere?: (width: number, height: number) => TitleAtmosphere;
  safeAreaEnv?: SafeAreaQueryEnv;
  hostApi?: TitleHostApi;
}

export interface TitleScreenReport {
  id: string;
  page: TitlePage;
  logoLoaded: boolean;
  logoPath: string;
  confirmDeleteSlotId: SaveSlotId | null;
  insets: TitleSafeInsets;
  slots: Record<SaveSlotId, { occupied: boolean; stage: string | null; clues: number; endingReached: boolean }>;
  lastPlayedSlotId: SaveSlotId | null;
  atmosphere: TitleAtmosphereReport | null;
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

function measureSpacedTextWidth(ctx: CanvasRenderingContext2D, text: string, spacing: number): number {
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
): number {
  const chars = Array.from(text);
  if (chars.length === 0) return 0;
  const totalW = measureSpacedTextWidth(ctx, text, spacing);
  let cursorX = centerX - totalW * 0.5;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    ctx.fillText(ch, cursorX, centerY);
    cursorX += ctx.measureText(ch).width + spacing;
  }
  return totalW;
}

function drawSpacedTextLeft(
  ctx: CanvasRenderingContext2D,
  text: string,
  leftX: number,
  centerY: number,
  spacing: number,
): number {
  const chars = Array.from(text);
  if (chars.length === 0) return 0;
  let cursorX = leftX;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    ctx.fillText(ch, cursorX, centerY);
    cursorX += ctx.measureText(ch).width + (i < chars.length - 1 ? spacing : 0);
  }
  return cursorX - leftX;
}

function drawSolidDiamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  ctx.fill();
}

function drawHollowDiamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  ctx.stroke();
}

const NO_LINE_START_CHARS = new Set(['，', '。', '、', '；', '：', '！', '？', '）', '》', '」', '.', ',', ')']);

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = '';
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const candidate = current + ch;
    if (current.length > 0 && ctx.measureText(candidate).width > maxWidth) {
      if (NO_LINE_START_CHARS.has(ch)) {
        // Chinese kinsoku: keep closing/pause punctuation attached to the end of current line
        lines.push(candidate.trimEnd());
        current = '';
      } else {
        lines.push(current.trimEnd());
        current = ch === ' ' ? '' : ch;
      }
    } else {
      current = candidate;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

function drawHeaderDivider(ctx: CanvasRenderingContext2D, centerX: number, y: number, halfWidth = 72): void {
  ctx.save();
  ctx.strokeStyle = TITLE_THEME.hairlineDivider;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(centerX - halfWidth, y);
  ctx.lineTo(centerX - 7, y);
  ctx.moveTo(centerX + 7, y);
  ctx.lineTo(centerX + halfWidth, y);
  ctx.stroke();
  ctx.fillStyle = TITLE_THEME.goldSubtle;
  drawSolidDiamond(ctx, centerX, y, 2.2);
  ctx.restore();
}

function parseSlotButtonId(buttonId: string, prefix: string): SaveSlotId | null {
  if (!buttonId.startsWith(prefix)) return null;
  const num = Number(buttonId.slice(prefix.length));
  if (num === 1 || num === 2 || num === 3) return num;
  return null;
}

/**
 * Full-screen 3-page Title system (HOME / ARCHIVE / ABOUT) with interactive WebGL2 fog-rain backdrop.
 * - Strict Victorian dark bronze-gold hairline aesthetic (2px radius, zero glassmorphism/modals/shimmer).
 * - Light haptic feedback exclusively for valid TITLE domain button actions.
 */
export class TitleScreen implements TitleScreenProvider {
  readonly id = 'return-to-1349-title-v1';
  readonly transparentBackground = true;

  private readonly saveStore: SaveStore;
  private readonly logoPath: string;
  private readonly safeAreaEnv?: SafeAreaQueryEnv;
  private readonly hostApi?: TitleHostApi;
  private readonly createAtmosphereFn: (w: number, h: number) => TitleAtmosphere;

  private atmosphere: TitleAtmosphere | null = null;
  private activeActions: TitleSlotActions | null = null;

  private width: number;
  private height: number;
  private insets: TitleSafeInsets;
  private page: TitlePage = 'HOME';
  private confirmDeleteSlotId: SaveSlotId | null = null;
  private active = false;
  private disposed = false;

  private logoImage: LogoImageLike | null = null;
  private logoLoaded = false;

  constructor(options: TitleScreenOptions) {
    this.width = Math.max(1, Math.round(options.width));
    this.height = Math.max(1, Math.round(options.height));
    this.saveStore = options.saveStore;
    this.logoPath = options.logoPath ?? 'static/wenjue-game-logo.png';
    this.safeAreaEnv = options.safeAreaEnv;
    this.hostApi = options.hostApi;
    this.createAtmosphereFn = options.createAtmosphere ?? ((w, h) => new TitleAtmosphere(w, h));
    this.insets = resolveTitleSafeInsets(this.width, this.height, this.safeAreaEnv);

    this.preloadLogo(this.logoPath, options.createLogoImage);
  }

  get currentPage(): TitlePage {
    return this.page;
  }

  get currentConfirmDeleteSlotId(): SaveSlotId | null {
    return this.confirmDeleteSlotId;
  }

  get atmosphereInstance(): TitleAtmosphere | null {
    return this.atmosphere;
  }

  private preloadLogo(logoPath: string, createLogoImage?: () => LogoImageLike): void {
    try {
      const img = (createLogoImage ?? defaultCreateLogoImage)();
      this.logoImage = img;
      img.onload = () => {
        if (this.disposed) return;
        this.logoLoaded = true;
        if (this.active && this.page === 'HOME') {
          this.activeActions?.invalidateHud();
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

  private triggerLightHaptic(): void {
    try {
      const fn =
        this.hostApi?.vibrateShort ??
        (typeof wx !== 'undefined' && typeof wx.vibrateShort === 'function'
          ? (opts: { type: 'light'; fail?: () => void }) => wx.vibrateShort(opts)
          : undefined);
      fn?.({ type: 'light', fail: () => {} });
    } catch {
      // Silent fallback
    }
  }

  private copyToClipboard(data: string): void {
    const showCopied = () => {
      try {
        const toastFn =
          this.hostApi?.showToast ??
          (typeof wx !== 'undefined' && typeof wx.showToast === 'function'
            ? (opts: { title: string; icon: 'none'; duration: number }) => wx.showToast(opts)
            : undefined);
        toastFn?.({ title: TITLE_COPY.copiedToast, icon: 'none', duration: 1500 });
      } catch {
        // Silent fallback
      }
    };
    try {
      const clipFn =
        this.hostApi?.setClipboardData ??
        (typeof wx !== 'undefined' && typeof wx.setClipboardData === 'function'
          ? (opts: { data: string; success?: () => void; fail?: () => void }) => wx.setClipboardData(opts)
          : undefined);
      if (clipFn) {
        clipFn({ data, success: showCopied, fail: () => {} });
      }
    } catch {
      // Silent fallback
    }
  }

  private getLogoNaturalSize(): { width: number; height: number } {
    if (this.logoLoaded && this.logoImage && this.logoImage.width > 0 && this.logoImage.height > 0) {
      return { width: this.logoImage.width, height: this.logoImage.height };
    }
    return { width: 512, height: 111 };
  }

  onEnter(actions?: TitleSlotActions): void {
    if (this.disposed) return;
    this.active = true;
    this.activeActions = actions ?? this.activeActions;
    this.page = 'HOME';
    this.confirmDeleteSlotId = null;
    this.insets = resolveTitleSafeInsets(this.width, this.height, this.safeAreaEnv);
    this.saveStore.reload();
    if (!this.atmosphere) {
      this.atmosphere = this.createAtmosphereFn(this.width, this.height);
    } else {
      this.atmosphere.resize(this.width, this.height);
    }
  }

  onLeave(): void {
    this.active = false;
    this.confirmDeleteSlotId = null;
    this.activeActions = null;
    if (this.atmosphere) {
      this.atmosphere.dispose();
      this.atmosphere = null;
    }
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.insets = resolveTitleSafeInsets(this.width, this.height, this.safeAreaEnv);
    this.atmosphere?.resize(this.width, this.height);
  }

  stepFrame(dtMs: number): void {
    if (!this.active || this.disposed) return;
    this.atmosphere?.step(dtMs);
  }

  renderBackground(
    renderer: Pick<THREE.WebGLRenderer, 'setRenderTarget' | 'setClearColor' | 'clear' | 'render'>,
  ): void {
    if (!this.active || this.disposed) return;
    if (!this.atmosphere) {
      this.atmosphere = this.createAtmosphereFn(this.width, this.height);
    }
    this.atmosphere.render(renderer);
  }

  handleBackgroundTouch(type: TouchEventType, clientX: number, clientY: number): void {
    if (!this.active || this.disposed) return;
    if (type === 'touchstart' && this.page === 'ARCHIVE' && this.confirmDeleteSlotId !== null) {
      this.confirmDeleteSlotId = null;
      this.activeActions?.invalidateHud();
    }
    this.atmosphere?.handleTouch(type, clientX, clientY);
  }

  getButtons(width: number, height: number): ReadonlyArray<HudButton> {
    if (width !== this.width || height !== this.height) {
      this.width = Math.max(1, Math.round(width));
      this.height = Math.max(1, Math.round(height));
      this.insets = resolveTitleSafeInsets(this.width, this.height, this.safeAreaEnv);
    }
    const { width: logoW, height: logoH } = this.getLogoNaturalSize();
    return computeTitlePageButtons(
      this.page,
      this.width,
      this.height,
      this.insets,
      this.saveStore.getData(),
      this.confirmDeleteSlotId,
      logoW,
      logoH,
    );
  }

  onButtonTap(buttonId: string, actions: TitleSlotActions): void {
    if (this.disposed) return;
    this.activeActions = actions;

    // 1. HOME buttons
    if (buttonId === TITLE_BUTTON_IDS.enterDream) {
      this.triggerLightHaptic();
      this.saveStore.reload();
      this.confirmDeleteSlotId = null;
      this.page = 'ARCHIVE';
      actions.invalidateHud();
      return;
    }

    if (buttonId === TITLE_BUTTON_IDS.about) {
      this.triggerLightHaptic();
      this.confirmDeleteSlotId = null;
      this.page = 'ABOUT';
      actions.invalidateHud();
      return;
    }

    // 2. Shared top-left back button
    if (buttonId === TITLE_BUTTON_IDS.back) {
      this.triggerLightHaptic();
      this.confirmDeleteSlotId = null;
      this.page = 'HOME';
      actions.invalidateHud();
      return;
    }

    // 3. ARCHIVE slot click (empty -> new game with OPENING_CG; occupied -> load directly into ROAM)
    const tappedSlotId = parseSlotButtonId(buttonId, 'archive-slot-');
    if (tappedSlotId !== null) {
      this.triggerLightHaptic();
      this.confirmDeleteSlotId = null;
      const existing = this.saveStore.getSlot(tappedSlotId);
      if (existing) {
        actions.loadSlot(tappedSlotId);
      } else {
        actions.startNewSlot(tappedSlotId);
      }
      return;
    }

    // 4. ARCHIVE inline delete state machine (no modal/drawer)
    const deleteSlotId = parseSlotButtonId(buttonId, 'archive-delete-');
    if (deleteSlotId !== null) {
      if (this.saveStore.getSlot(deleteSlotId) !== null) {
        this.triggerLightHaptic();
        this.confirmDeleteSlotId = deleteSlotId;
        actions.invalidateHud();
      }
      return;
    }

    const confirmSlotId = parseSlotButtonId(buttonId, 'archive-confirm-delete-');
    if (confirmSlotId !== null) {
      this.triggerLightHaptic();
      this.saveStore.deleteSlot(confirmSlotId);
      this.confirmDeleteSlotId = null;
      actions.invalidateHud();
      return;
    }

    const cancelSlotId = parseSlotButtonId(buttonId, 'archive-cancel-delete-');
    if (cancelSlotId !== null) {
      this.triggerLightHaptic();
      this.confirmDeleteSlotId = null;
      actions.invalidateHud();
      return;
    }

    // 5. ABOUT copy contact rows
    if (buttonId === TITLE_BUTTON_IDS.copyGithub) {
      this.triggerLightHaptic();
      this.copyToClipboard(TITLE_COPY.githubUrl);
      return;
    }

    if (buttonId === TITLE_BUTTON_IDS.copyEmail) {
      this.triggerLightHaptic();
      this.copyToClipboard(TITLE_COPY.emailAddress);
      return;
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    pressedButtonId: string | null,
  ): void {
    if (this.disposed) return;
    if (width !== this.width || height !== this.height) {
      this.width = Math.max(1, Math.round(width));
      this.height = Math.max(1, Math.round(height));
      this.insets = resolveTitleSafeInsets(this.width, this.height, this.safeAreaEnv);
    }

    if (this.page === 'HOME') {
      this.renderHome(ctx, pressedButtonId);
    } else if (this.page === 'ARCHIVE') {
      this.renderArchive(ctx, pressedButtonId);
    } else {
      this.renderAbout(ctx, pressedButtonId);
    }
  }

  private renderHome(ctx: CanvasRenderingContext2D, pressedButtonId: string | null): void {
    const { width: logoW, height: logoH } = this.getLogoNaturalSize();
    const layout = computeHomeLayout(this.width, this.height, this.insets, logoW, logoH);

    // 1. Centered Wenjue Game Logo ONLY (no subtitle, no version, no health notice)
    const { logoRect } = layout;
    if (this.logoLoaded && this.logoImage) {
      ctx.drawImage(
        this.logoImage as unknown as CanvasImageSource,
        logoRect.x,
        logoRect.y,
        logoRect.width,
        logoRect.height,
      );
    } else {
      ctx.font = `400 30px ${TITLE_THEME.serifFont}`;
      ctx.fillStyle = TITLE_THEME.textPrimary;
      drawSpacedText(
        ctx,
        TITLE_COPY.brandFallback,
        logoRect.x + logoRect.width * 0.5,
        logoRect.y + logoRect.height * 0.5,
        8,
      );
    }

    // 2. Left Primary Ceremonial Button: 步入梦境
    this.drawPrimaryCeremonialButton(
      ctx,
      layout.enterButton,
      pressedButtonId === layout.enterButton.id,
    );

    // 3. Right Secondary Hairline Button: 关于作品
    this.drawSecondaryHairlineButton(
      ctx,
      layout.aboutButton,
      pressedButtonId === layout.aboutButton.id,
    );
  }

  private renderArchive(ctx: CanvasRenderingContext2D, pressedButtonId: string | null): void {
    const layout = computeArchiveLayout(this.width, this.height, this.insets);
    const data = this.saveStore.getData();

    // Top bar: left back nav + centered header + empty top-right for WeChat capsule
    this.drawTextNavButton(ctx, layout.backButton, pressedButtonId === layout.backButton.id);

    ctx.font = `400 16px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = TITLE_THEME.textPrimary;
    drawSpacedText(ctx, TITLE_COPY.archiveTitle, layout.headerCenterX, layout.headerTitleY, 4);
    drawHeaderDivider(ctx, layout.headerCenterX, layout.dividerY, 68);

    ctx.font = `400 10.5px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = 'rgba(239, 228, 204, 0.46)';
    drawSpacedText(ctx, TITLE_COPY.archiveCaption, layout.headerCenterX, layout.captionY, 1.4);

    // Three equal-width archive slot columns
    for (const slot of layout.slots) {
      const record = data.slots[slot.slotId];
      const slotBtnId = TITLE_BUTTON_IDS.slot(slot.slotId);
      const isPressed = pressedButtonId === slotBtnId;
      const isLastPlayed = data.lastPlayedSlotId === slot.slotId && record !== null;

      this.drawArchiveSlotCard(ctx, slot.cardRect, slot.romanLabel, record, isPressed, isLastPlayed);

      if (record) {
        if (this.confirmDeleteSlotId === slot.slotId) {
          const confirmId = TITLE_BUTTON_IDS.confirmDeleteSlot(slot.slotId);
          const cancelId = TITLE_BUTTON_IDS.cancelDeleteSlot(slot.slotId);
          this.drawInlineTextAction(
            ctx,
            slot.confirmDeleteRect,
            TITLE_COPY.confirmDelete,
            pressedButtonId === confirmId,
            TITLE_THEME.dangerText,
            TITLE_THEME.dangerUnderline,
          );
          this.drawInlineTextAction(
            ctx,
            slot.cancelDeleteRect,
            TITLE_COPY.cancelDelete,
            pressedButtonId === cancelId,
            'rgba(239, 228, 204, 0.62)',
            TITLE_THEME.goldHex,
          );
        } else {
          const deleteId = TITLE_BUTTON_IDS.deleteSlot(slot.slotId);
          this.drawInlineTextAction(
            ctx,
            slot.deleteRect,
            TITLE_COPY.deleteSlot,
            pressedButtonId === deleteId,
            'rgba(239, 228, 204, 0.46)',
            TITLE_THEME.goldHex,
          );
        }
      }
    }
  }

  private renderAbout(ctx: CanvasRenderingContext2D, pressedButtonId: string | null): void {
    const layout = computeAboutLayout(this.width, this.height, this.insets);

    // Top bar
    this.drawTextNavButton(ctx, layout.backButton, pressedButtonId === layout.backButton.id);

    ctx.font = `400 16px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = TITLE_THEME.textPrimary;
    drawSpacedText(ctx, TITLE_COPY.aboutTitle, layout.headerCenterX, layout.headerTitleY, 4);
    drawHeaderDivider(ctx, layout.headerCenterX, layout.dividerY, 68);

    // Center 1px antique gold vertical hairline divider
    ctx.save();
    ctx.strokeStyle = TITLE_THEME.hairlineDivider;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(layout.verticalDividerX + 0.5, layout.contentTop + 4);
    ctx.lineTo(layout.verticalDividerX + 0.5, layout.contentTop + layout.contentHeight - 4);
    ctx.stroke();
    ctx.restore();

    // Left column: work & independent author
    let leftY = layout.contentTop + 14;
    ctx.font = `400 18px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = TITLE_THEME.textPrimary;
    drawSpacedTextLeft(ctx, TITLE_COPY.aboutBrand, layout.leftColX, leftY, 3.2);

    leftY += 26;
    ctx.font = `400 11.5px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = 'rgba(208, 179, 120, 0.84)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(TITLE_COPY.aboutAuthor, layout.leftColX, leftY);

    leftY += 22;
    ctx.strokeStyle = 'rgba(208, 179, 120, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(layout.leftColX, leftY);
    ctx.lineTo(layout.leftColX + Math.min(72, layout.leftColWidth), leftY);
    ctx.stroke();

    leftY += 20;
    ctx.font = `400 12px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = 'rgba(239, 228, 204, 0.80)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const descLines = wrapTextLines(ctx, TITLE_COPY.aboutDesc, layout.leftColWidth);
    for (const line of descLines) {
      ctx.fillText(line, layout.leftColX, leftY);
      leftY += 21;
    }

    // Bottom footnote in left column
    ctx.font = `400 10.5px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = 'rgba(239, 228, 204, 0.42)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    const footLines = wrapTextLines(ctx, TITLE_COPY.aboutFootnote, layout.leftColWidth);
    const footBaseY = layout.contentTop + layout.contentHeight - 2;
    for (let i = 0; i < footLines.length; i++) {
      const y = footBaseY - (footLines.length - 1 - i) * 16;
      ctx.fillText(footLines[i], layout.leftColX, y);
    }

    // Right column: tech credits & contact copy rows
    let rightY = layout.contentTop + 12;
    this.drawSectionHeading(ctx, TITLE_COPY.creditsHeading, layout.rightColX, rightY);

    rightY += 20;
    ctx.font = `400 11px ${TITLE_THEME.monoFont}`;
    ctx.fillStyle = 'rgba(239, 228, 204, 0.66)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(TITLE_COPY.techStack, layout.rightColX, rightY);

    rightY += 21;
    ctx.font = `400 11.5px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = 'rgba(239, 228, 204, 0.76)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const creditLines = wrapTextLines(ctx, TITLE_COPY.creditsBody, layout.rightColWidth);
    const maxCreditBottom = layout.githubButton.rect.y - 28;
    for (const line of creditLines) {
      if (rightY > maxCreditBottom) break;
      ctx.fillText(line, layout.rightColX, rightY);
      rightY += 19;
    }

    const contactHeadingY = layout.githubButton.rect.y - 16;
    this.drawSectionHeading(ctx, TITLE_COPY.contactHeading, layout.rightColX, contactHeadingY);

    this.drawCopyRowButton(
      ctx,
      layout.githubButton.rect,
      TITLE_COPY.githubLabel,
      TITLE_COPY.githubDisplay,
      pressedButtonId === layout.githubButton.id,
    );
    this.drawCopyRowButton(
      ctx,
      layout.emailButton.rect,
      TITLE_COPY.emailLabel,
      TITLE_COPY.emailAddress,
      pressedButtonId === layout.emailButton.id,
    );
  }

  private drawPrimaryCeremonialButton(
    ctx: CanvasRenderingContext2D,
    btn: Readonly<HudButton>,
    pressed: boolean,
  ): void {
    const { x, y, width, height } = btn.rect;
    const cx = x + width * 0.5;
    const cy = y + height * 0.5;

    strokeRoundedRect(ctx, x, y, width, height, 2);
    ctx.fillStyle = pressed ? TITLE_THEME.pressedGlaze : TITLE_THEME.primaryBg;
    ctx.fill();

    ctx.lineWidth = 1;
    ctx.strokeStyle = pressed ? TITLE_THEME.pressedBorder : TITLE_THEME.primaryBorder;
    ctx.stroke();

    // Inset 3px inner gold frame
    strokeRoundedRect(ctx, x + 3, y + 3, width - 6, height - 6, 1);
    ctx.lineWidth = 1;
    ctx.strokeStyle = pressed ? 'rgba(232, 206, 152, 0.46)' : TITLE_THEME.primaryInnerBorder;
    ctx.stroke();

    ctx.font = `400 14px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = TITLE_THEME.textPrimary;
    const spacing = 3.6;
    const labelW = drawSpacedText(ctx, btn.label, cx, cy + 0.5, spacing);

    // Flanking 2.5px solid antique gold diamonds
    const offset = labelW * 0.5 + 11;
    ctx.fillStyle = pressed ? TITLE_THEME.pressedBorder : TITLE_THEME.goldHex;
    drawSolidDiamond(ctx, cx - offset, cy, 2.5);
    drawSolidDiamond(ctx, cx + offset, cy, 2.5);
  }

  private drawSecondaryHairlineButton(
    ctx: CanvasRenderingContext2D,
    btn: Readonly<HudButton>,
    pressed: boolean,
  ): void {
    const { x, y, width, height } = btn.rect;
    const cx = x + width * 0.5;
    const cy = y + height * 0.5;

    strokeRoundedRect(ctx, x, y, width, height, 2);
    ctx.fillStyle = pressed ? TITLE_THEME.pressedGlaze : TITLE_THEME.secondaryBg;
    ctx.fill();

    ctx.lineWidth = 1;
    ctx.strokeStyle = pressed ? TITLE_THEME.pressedBorder : TITLE_THEME.secondaryBorder;
    ctx.stroke();

    ctx.font = `400 13px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = pressed ? TITLE_THEME.textPrimary : TITLE_THEME.secondaryText;
    drawSpacedText(ctx, btn.label, cx, cy + 0.5, 3.0);
  }

  private drawTextNavButton(
    ctx: CanvasRenderingContext2D,
    btn: Readonly<HudButton>,
    pressed: boolean,
  ): void {
    const { x, y, height } = btn.rect;
    const cy = y + height * 0.5;

    ctx.font = `400 12.5px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = pressed ? TITLE_THEME.textPrimary : 'rgba(239, 228, 204, 0.68)';
    const w = drawSpacedTextLeft(ctx, btn.label, x, cy, 1.5);
    if (pressed) {
      ctx.strokeStyle = TITLE_THEME.goldHex;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, cy + 9.5);
      ctx.lineTo(x + w, cy + 9.5);
      ctx.stroke();
    }
  }

  private drawInlineTextAction(
    ctx: CanvasRenderingContext2D,
    rect: Readonly<{ x: number; y: number; width: number; height: number }>,
    label: string,
    pressed: boolean,
    color: string,
    underlineColor: string,
  ): void {
    const cx = rect.x + rect.width * 0.5;
    const cy = rect.y + rect.height * 0.5;
    ctx.font = `400 11.5px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = pressed ? TITLE_THEME.textPrimary : color;
    const textW = drawSpacedText(ctx, label, cx, cy, 1.5);
    if (pressed) {
      ctx.strokeStyle = underlineColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - textW * 0.5, cy + 8.5);
      ctx.lineTo(cx + textW * 0.5, cy + 8.5);
      ctx.stroke();
    }
  }

  private drawArchiveSlotCard(
    ctx: CanvasRenderingContext2D,
    rect: Readonly<{ x: number; y: number; width: number; height: number }>,
    romanLabel: string,
    record: SaveSlotRecord | null,
    pressed: boolean,
    isLastPlayed: boolean,
  ): void {
    const { x, y, width, height } = rect;
    const cx = x + width * 0.5;

    if (!record) {
      // Empty slot
      strokeRoundedRect(ctx, x, y, width, height, 2);
      ctx.fillStyle = pressed ? TITLE_THEME.pressedGlaze : TITLE_THEME.emptySlotBg;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = pressed ? TITLE_THEME.pressedBorder : TITLE_THEME.emptySlotBorder;
      ctx.stroke();

      // Top roman header
      ctx.font = `400 11px ${TITLE_THEME.serifFont}`;
      ctx.fillStyle = 'rgba(208, 179, 120, 0.56)';
      drawSpacedText(ctx, romanLabel, cx, y + 21, 2.2);

      // Center hollow diamond + empty title
      ctx.strokeStyle = pressed ? TITLE_THEME.pressedBorder : 'rgba(208, 179, 120, 0.48)';
      ctx.lineWidth = 1;
      drawHollowDiamond(ctx, cx, y + Math.round(height * 0.44), 5.2);

      ctx.font = `400 13.5px ${TITLE_THEME.serifFont}`;
      ctx.fillStyle = pressed ? TITLE_THEME.textPrimary : 'rgba(239, 228, 204, 0.62)';
      drawSpacedText(ctx, TITLE_COPY.emptySlotTitle, cx, y + Math.round(height * 0.61), 2.5);

      ctx.font = `400 10.5px ${TITLE_THEME.serifFont}`;
      ctx.fillStyle = 'rgba(239, 228, 204, 0.36)';
      drawSpacedText(ctx, TITLE_COPY.emptySlotHint, cx, y + height - 22, 1.4);
      return;
    }

    // Occupied slot: ceremonial double gold hairline frame
    strokeRoundedRect(ctx, x, y, width, height, 2);
    ctx.fillStyle = pressed ? TITLE_THEME.pressedGlaze : TITLE_THEME.primaryBg;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = pressed ? TITLE_THEME.pressedBorder : TITLE_THEME.goldCeremonial;
    ctx.stroke();

    strokeRoundedRect(ctx, x + 3, y + 3, width - 6, height - 6, 1);
    ctx.lineWidth = 1;
    ctx.strokeStyle = pressed ? 'rgba(232, 206, 152, 0.45)' : TITLE_THEME.goldInner;
    ctx.stroke();

    // Top roman label
    ctx.font = `400 11px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = 'rgba(208, 179, 120, 0.80)';
    drawSpacedText(ctx, romanLabel, cx, y + 21, 2.2);

    // Top-right micro gold diamond for most recently played slot
    if (isLastPlayed) {
      ctx.fillStyle = TITLE_THEME.goldHex;
      drawSolidDiamond(ctx, x + width - 14, y + 14, 2.8);
    }

    // Subtle hairline below slot header
    ctx.strokeStyle = 'rgba(208, 179, 120, 0.20)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 18, y + 34);
    ctx.lineTo(x + width - 18, y + 34);
    ctx.stroke();

    // World stage title
    const stageLabel = getSlotStageLabel(record);
    ctx.font = `400 15.5px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = TITLE_THEME.textPrimary;
    drawSpacedText(ctx, stageLabel, cx, y + Math.round(height * 0.43), 3.0);

    // Monospace timestamp MM-DD HH:mm
    ctx.font = `400 10.5px ${TITLE_THEME.monoFont}`;
    ctx.fillStyle = 'rgba(239, 228, 204, 0.50)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatSaveTime(record.savedAt), cx, y + Math.round(height * 0.58));

    // Bottom investigation progress: "调查进度 X / 10" + 2px antique gold bar
    const progress = getSlotProgressSummary(record);
    const padX = 18;
    const barW = Math.max(40, width - padX * 2);
    const barX = x + padX;
    const barY = y + height - 20;

    ctx.font = `400 10.5px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = 'rgba(208, 179, 120, 0.82)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(progress.label, cx, barY - 12);

    ctx.fillStyle = TITLE_THEME.goldTrack;
    ctx.fillRect(barX, barY, barW, 2);

    const fillW = Math.round(barW * progress.ratio);
    if (fillW > 0) {
      ctx.fillStyle = TITLE_THEME.goldHex;
      ctx.fillRect(barX, barY, fillW, 2);
      ctx.fillStyle = TITLE_THEME.textPrimary;
      ctx.fillRect(Math.max(barX, barX + fillW - 2.5), barY - 0.5, 2.5, 3);
    }
  }

  private drawSectionHeading(ctx: CanvasRenderingContext2D, title: string, x: number, y: number): void {
    ctx.fillStyle = TITLE_THEME.goldHex;
    drawSolidDiamond(ctx, x + 2.5, y, 2.2);
    ctx.font = `400 11.5px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = 'rgba(208, 179, 120, 0.86)';
    drawSpacedTextLeft(ctx, title, x + 10, y, 1.8);
  }

  private drawCopyRowButton(
    ctx: CanvasRenderingContext2D,
    rect: Readonly<{ x: number; y: number; width: number; height: number }>,
    label: string,
    value: string,
    pressed: boolean,
  ): void {
    const { x, y, width, height } = rect;
    const cy = y + height * 0.5;

    strokeRoundedRect(ctx, x, y, width, height, 2);
    ctx.fillStyle = pressed ? TITLE_THEME.pressedGlaze : TITLE_THEME.copyRowBg;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = pressed ? TITLE_THEME.pressedBorder : TITLE_THEME.copyRowBorder;
    ctx.stroke();

    ctx.font = `400 10.5px ${TITLE_THEME.monoFont}`;
    ctx.fillStyle = pressed ? TITLE_THEME.pressedBorder : 'rgba(208, 179, 120, 0.84)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 10, cy + 0.5);

    const valX = x + 58;
    ctx.font = `400 10.5px ${TITLE_THEME.monoFont}`;
    ctx.fillStyle = pressed ? TITLE_THEME.textPrimary : 'rgba(239, 228, 204, 0.80)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    // Truncate gently only if viewport is unusually narrow
    const maxValW = Math.max(40, width - 98);
    let shown = value;
    while (shown.length > 6 && ctx.measureText(shown).width > maxValW) {
      shown = `${shown.slice(0, -2)}…`;
    }
    ctx.fillText(shown, valX, cy + 0.5);

    ctx.font = `400 10px ${TITLE_THEME.serifFont}`;
    ctx.fillStyle = pressed ? TITLE_THEME.textPrimary : 'rgba(208, 179, 120, 0.58)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(TITLE_COPY.copyHint, x + width - 9, cy + 0.5);
  }

  report(): Record<string, unknown> {
    const data = this.saveStore.getData();
    const slotsReport: TitleScreenReport['slots'] = {
      1: this.summarizeSlot(data.slots[1]),
      2: this.summarizeSlot(data.slots[2]),
      3: this.summarizeSlot(data.slots[3]),
    };
    const report: TitleScreenReport = {
      id: this.id,
      page: this.page,
      logoLoaded: this.logoLoaded,
      logoPath: this.logoPath,
      confirmDeleteSlotId: this.confirmDeleteSlotId,
      insets: { ...this.insets },
      slots: slotsReport,
      lastPlayedSlotId: data.lastPlayedSlotId,
      atmosphere: this.atmosphere?.report() ?? null,
    };
    return report as unknown as Record<string, unknown>;
  }

  private summarizeSlot(record: SaveSlotRecord | null) {
    if (!record) {
      return { occupied: false, stage: null, clues: 0, endingReached: false };
    }
    return {
      occupied: true,
      stage: getSlotStageLabel(record),
      clues: record.heardClues.length,
      endingReached: record.endingReached,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    this.activeActions = null;
    if (this.logoImage) {
      this.logoImage.onload = null;
      this.logoImage.onerror = null;
      this.logoImage = null;
    }
    if (this.atmosphere) {
      this.atmosphere.dispose();
      this.atmosphere = null;
    }
  }
}
