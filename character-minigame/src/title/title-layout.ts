import { HUD_THEME, type HudButton, type HudRect } from '../hud/hud-layout';
import { SAVE_SLOT_IDS, type SaveSlotId, type SaveStoreData } from '../game/save-store';

export type TitlePage = 'HOME' | 'ARCHIVE' | 'ABOUT';

export interface TitleSafeInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
  capsuleRightClearance: number;
}

export interface ArchiveSlotLayout {
  slotId: SaveSlotId;
  romanLabel: string;
  cardRect: HudRect;
  deleteRect: HudRect;
  confirmDeleteRect: HudRect;
  cancelDeleteRect: HudRect;
}

export interface HomePageLayout {
  insets: TitleSafeInsets;
  logoRect: HudRect;
  enterButton: HudButton;
  aboutButton: HudButton;
}

export interface ArchivePageLayout {
  insets: TitleSafeInsets;
  backButton: HudButton;
  headerCenterX: number;
  headerTitleY: number;
  dividerY: number;
  captionY: number;
  slots: ArchiveSlotLayout[];
}

export interface AboutPageLayout {
  insets: TitleSafeInsets;
  backButton: HudButton;
  headerCenterX: number;
  headerTitleY: number;
  dividerY: number;
  contentTop: number;
  contentHeight: number;
  verticalDividerX: number;
  leftColX: number;
  leftColWidth: number;
  rightColX: number;
  rightColWidth: number;
  githubButton: HudButton;
  emailButton: HudButton;
}

export const TITLE_COPY = {
  brandFallback: '文珏游戏',
  enterDream: '步入梦境',
  aboutWork: '关于作品',
  back: '← 返回',
  archiveTitle: '梦境档案',
  archiveCaption: '探索进度将自动记录于所选档案',
  slotRomans: {
    1: '档案 Ⅰ',
    2: '档案 Ⅱ',
    3: '档案 Ⅲ',
  } as Record<SaveSlotId, string>,
  emptySlotTitle: '空白梦境',
  emptySlotHint: '轻触开启新程',
  deleteSlot: '抹去',
  confirmDelete: '确认抹去',
  cancelDelete: '取消',
  aboutTitle: '关于作品',
  aboutBrand: '文珏游戏',
  aboutAuthor: 'Jaelowen · 独立开发者',
  aboutDesc:
    '一部运行于移动端 WebGL2 的第三人称雨夜探索作品，记录对实时光影、角色建模与空间声场的独立探索。',
  aboutFootnote: '个人非商业独立作品 · 无登录 · 无广告 · 无内购',
  creditsHeading: '技术实现与致谢',
  techStack: 'Three.js · WebGL2 · Blender · Spatial Audio',
  creditsBody:
    '特别致谢微羊（@minisheep）提供的 Three.js 微信小游戏适配层与构建工具支持，以及所有开源图形与音频社区的贡献者。',
  contactHeading: '开源与联系',
  githubLabel: 'GitHub',
  githubDisplay: 'github.com/Jaelowen/return-to-1349',
  githubUrl: 'https://github.com/Jaelowen/return-to-1349',
  emailLabel: 'Email',
  emailAddress: 'jaelowenliu@gmail.com',
  copyHint: '复制',
  copiedToast: '已复制',
} as const;

export const TITLE_THEME = {
  ...HUD_THEME,
  primaryBg: 'rgba(8, 10, 12, 0.72)',
  primaryBorder: 'rgba(208, 179, 120, 0.78)',
  primaryInnerBorder: 'rgba(208, 179, 120, 0.26)',
  secondaryBg: 'rgba(8, 10, 12, 0.50)',
  secondaryBorder: 'rgba(208, 179, 120, 0.44)',
  secondaryText: 'rgba(239, 228, 204, 0.88)',
  emptySlotBg: 'rgba(8, 10, 12, 0.42)',
  emptySlotBorder: 'rgba(208, 179, 120, 0.30)',
  pressedGlaze: 'rgba(208, 179, 120, 0.16)',
  pressedBorder: '#e8ce98',
  dangerText: '#d48c78',
  dangerUnderline: 'rgba(212, 140, 120, 0.82)',
  hairlineDivider: 'rgba(208, 179, 120, 0.30)',
  copyRowBg: 'rgba(8, 10, 12, 0.48)',
  copyRowBorder: 'rgba(208, 179, 120, 0.38)',
} as const;

export const TITLE_BUTTON_IDS = {
  enterDream: 'title-enter-dream',
  about: 'title-about',
  back: 'title-back',
  slot: (id: SaveSlotId) => `archive-slot-${id}`,
  deleteSlot: (id: SaveSlotId) => `archive-delete-${id}`,
  confirmDeleteSlot: (id: SaveSlotId) => `archive-confirm-delete-${id}`,
  cancelDeleteSlot: (id: SaveSlotId) => `archive-cancel-delete-${id}`,
  copyGithub: 'about-copy-github',
  copyEmail: 'about-copy-email',
} as const;

export interface SafeAreaQueryEnv {
  getWindowInfo?: () => {
    safeArea?: { left?: number; right?: number; top?: number; bottom?: number };
  };
  getMenuButtonBoundingClientRect?: () => {
    left?: number;
    right?: number;
    top?: number;
    bottom?: number;
    width?: number;
    height?: number;
  };
}

export function resolveTitleSafeInsets(
  width: number,
  height: number,
  env?: SafeAreaQueryEnv,
): TitleSafeInsets {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  let left = 22;
  let right = 22;
  let top = 16;
  let bottom = 14;
  let capsuleRightClearance = 116;

  try {
    const getWin =
      env?.getWindowInfo ??
      (typeof wx !== 'undefined' && typeof wx.getWindowInfo === 'function'
        ? () => wx.getWindowInfo()
        : undefined);
    const info = getWin?.();
    const sa = info?.safeArea;
    if (sa) {
      if (typeof sa.left === 'number' && Number.isFinite(sa.left) && sa.left >= 0 && sa.left < w * 0.25) {
        left = Math.max(left, Math.round(sa.left) + 8);
      }
      if (typeof sa.right === 'number' && Number.isFinite(sa.right) && sa.right > w * 0.75 && sa.right <= w) {
        right = Math.max(right, Math.round(w - sa.right) + 8);
      }
      if (typeof sa.top === 'number' && Number.isFinite(sa.top) && sa.top >= 0 && sa.top < h * 0.2) {
        top = Math.max(top, Math.round(sa.top) + 6);
      }
      if (typeof sa.bottom === 'number' && Number.isFinite(sa.bottom) && sa.bottom > h * 0.8 && sa.bottom <= h) {
        bottom = Math.max(bottom, Math.round(h - sa.bottom) + 6);
      }
    }
  } catch {
    // Keep safe defaults
  }

  try {
    const getMenu =
      env?.getMenuButtonBoundingClientRect ??
      (typeof wx !== 'undefined' && typeof wx.getMenuButtonBoundingClientRect === 'function'
        ? () => wx.getMenuButtonBoundingClientRect()
        : undefined);
    const rect = getMenu?.();
    if (rect && typeof rect.left === 'number' && Number.isFinite(rect.left) && rect.left > w * 0.5 && rect.left < w) {
      capsuleRightClearance = Math.max(capsuleRightClearance, Math.round(w - rect.left) + 14);
    }
  } catch {
    // Keep safe default capsule clearance
  }

  return { top, bottom, left, right, capsuleRightClearance };
}

export function computeTitleLogoRect(
  width: number,
  height: number,
  naturalWidth = 512,
  naturalHeight = 111,
): HudRect {
  const aspect = naturalWidth > 0 && naturalHeight > 0 ? naturalWidth / naturalHeight : 512 / 111;
  const maxW = Math.min(176, Math.max(100, Math.round(width * 0.195)));
  const maxH = Math.min(44, Math.max(24, Math.round(height * 0.11)));
  let drawW = maxW;
  let drawH = Math.round(drawW / aspect);
  if (drawH > maxH) {
    drawH = maxH;
    drawW = Math.round(drawH * aspect);
  }
  const x = Math.round((width - drawW) * 0.5);
  const y = Math.round(height * 0.40 - drawH * 0.5);
  return { x, y, width: drawW, height: drawH };
}

export function computeHomeLayout(
  width: number,
  height: number,
  insets: TitleSafeInsets,
  logoNatW = 512,
  logoNatH = 111,
): HomePageLayout {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const logoRect = computeTitleLogoRect(w, h, logoNatW, logoNatH);

  const btnW = Math.min(156, Math.max(132, Math.round((w * 0.175) / 2) * 2));
  const btnH = 42;
  const gap = Math.min(30, Math.max(18, Math.round((w * 0.032) / 2) * 2));
  const totalW = btnW * 2 + gap;
  const startX = Math.round((w - totalW) * 0.5);
  const maxBtnY = h - insets.bottom - btnH - 12;
  const minBtnY = logoRect.y + logoRect.height + 30;
  const btnY = Math.max(minBtnY, Math.min(maxBtnY, Math.round(h * 0.67 - btnH * 0.5)));

  return {
    insets,
    logoRect,
    enterButton: {
      id: TITLE_BUTTON_IDS.enterDream,
      label: TITLE_COPY.enterDream,
      rect: { x: startX, y: btnY, width: btnW, height: btnH },
      style: 'ceremonial',
      hitPad: 10,
      ornament: true,
    },
    aboutButton: {
      id: TITLE_BUTTON_IDS.about,
      label: TITLE_COPY.aboutWork,
      rect: { x: startX + btnW + gap, y: btnY, width: btnW, height: btnH },
      style: 'subtle',
      hitPad: 10,
    },
  };
}

function makeBackButton(insets: TitleSafeInsets): HudButton {
  return {
    id: TITLE_BUTTON_IDS.back,
    label: TITLE_COPY.back,
    rect: { x: insets.left, y: insets.top, width: 76, height: 30 },
    style: 'text',
    hitPad: 12,
  };
}

export function computeArchiveLayout(
  width: number,
  height: number,
  insets: TitleSafeInsets,
): ArchivePageLayout {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const backButton = makeBackButton(insets);

  const headerCenterX = Math.round(w * 0.5);
  const headerTitleY = insets.top + 15;
  const dividerY = insets.top + 33;
  const captionY = insets.top + 48;

  const horizMargin = Math.max(insets.left, insets.right, 24);
  const availW = Math.min(w - horizMargin * 2, 684);
  const gap = Math.min(20, Math.max(12, Math.round(availW * 0.03)));
  const cardW = Math.max(140, Math.floor((availW - gap * 2) / 3));
  const totalW = cardW * 3 + gap * 2;
  const startX = Math.round((w - totalW) * 0.5);

  const bandTop = captionY + 20;
  const actionRowH = 26;
  const actionGap = 10;
  const bandBottom = h - insets.bottom - actionGap - actionRowH - 6;
  const availH = Math.max(126, bandBottom - bandTop);
  const cardH = Math.min(182, Math.max(126, Math.round(availH)));
  const cardY = bandTop + Math.max(0, Math.round((availH - cardH) * 0.42));
  const actionY = cardY + cardH + actionGap;

  const slots: ArchiveSlotLayout[] = SAVE_SLOT_IDS.map((slotId, index) => {
    const x = startX + index * (cardW + gap);
    const cx = x + cardW * 0.5;
    const delW = 58;
    const confirmW = 72;
    const cancelW = 44;
    const confirmGap = 16;
    const pairW = confirmW + confirmGap + cancelW;
    const pairStartX = Math.round(cx - pairW * 0.5);

    return {
      slotId,
      romanLabel: TITLE_COPY.slotRomans[slotId],
      cardRect: { x, y: cardY, width: cardW, height: cardH },
      deleteRect: { x: Math.round(cx - delW * 0.5), y: actionY, width: delW, height: actionRowH },
      confirmDeleteRect: { x: pairStartX, y: actionY, width: confirmW, height: actionRowH },
      cancelDeleteRect: {
        x: pairStartX + confirmW + confirmGap,
        y: actionY,
        width: cancelW,
        height: actionRowH,
      },
    };
  });

  return {
    insets,
    backButton,
    headerCenterX,
    headerTitleY,
    dividerY,
    captionY,
    slots,
  };
}

export function computeAboutLayout(
  width: number,
  height: number,
  insets: TitleSafeInsets,
): AboutPageLayout {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const backButton = makeBackButton(insets);

  const headerCenterX = Math.round(w * 0.5);
  const headerTitleY = insets.top + 15;
  const dividerY = insets.top + 33;

  const horizMargin = Math.max(insets.left, insets.right, 28);
  const totalW = Math.min(w - horizMargin * 2, 704);
  const startX = Math.round((w - totalW) * 0.5);

  const bandTop = dividerY + 22;
  const bandBottom = h - Math.max(insets.bottom + 12, 22);
  const availH = Math.max(180, bandBottom - bandTop);
  const contentHeight = Math.min(244, availH);
  const contentTop = bandTop + Math.max(0, Math.round((availH - contentHeight) * 0.42));

  const verticalDividerX = Math.round(startX + totalW * 0.44);
  const colPad = Math.min(28, Math.max(16, Math.round(totalW * 0.036)));
  const leftColX = startX;
  const leftColWidth = Math.max(150, verticalDividerX - colPad - leftColX);
  const rightColX = verticalDividerX + colPad;
  const rightColWidth = Math.max(180, startX + totalW - rightColX);

  const rowH = 30;
  const rowGap = 8;
  const emailY = contentTop + contentHeight - rowH;
  const githubY = emailY - rowGap - rowH;

  return {
    insets,
    backButton,
    headerCenterX,
    headerTitleY,
    dividerY,
    contentTop,
    contentHeight,
    verticalDividerX,
    leftColX,
    leftColWidth,
    rightColX,
    rightColWidth,
    githubButton: {
      id: TITLE_BUTTON_IDS.copyGithub,
      label: TITLE_COPY.githubLabel,
      rect: { x: rightColX, y: githubY, width: rightColWidth, height: rowH },
      style: 'subtle',
      hitPad: 6,
    },
    emailButton: {
      id: TITLE_BUTTON_IDS.copyEmail,
      label: TITLE_COPY.emailLabel,
      rect: { x: rightColX, y: emailY, width: rightColWidth, height: rowH },
      style: 'subtle',
      hitPad: 6,
    },
  };
}

export function computeTitlePageButtons(
  page: TitlePage,
  width: number,
  height: number,
  insets: TitleSafeInsets,
  saveData: Readonly<SaveStoreData>,
  confirmDeleteSlotId: SaveSlotId | null,
  logoNatW = 512,
  logoNatH = 111,
): HudButton[] {
  if (page === 'HOME') {
    const layout = computeHomeLayout(width, height, insets, logoNatW, logoNatH);
    return [layout.enterButton, layout.aboutButton];
  }

  if (page === 'ARCHIVE') {
    const layout = computeArchiveLayout(width, height, insets);
    const buttons: HudButton[] = [layout.backButton];
    for (const slot of layout.slots) {
      const record = saveData.slots[slot.slotId];
      buttons.push({
        id: TITLE_BUTTON_IDS.slot(slot.slotId),
        label: slot.romanLabel,
        rect: { ...slot.cardRect },
        style: record ? 'ceremonial' : 'subtle',
        hitPad: 4,
      });
      if (record) {
        if (confirmDeleteSlotId === slot.slotId) {
          buttons.push(
            {
              id: TITLE_BUTTON_IDS.confirmDeleteSlot(slot.slotId),
              label: TITLE_COPY.confirmDelete,
              rect: { ...slot.confirmDeleteRect },
              style: 'text',
              hitPad: 6,
            },
            {
              id: TITLE_BUTTON_IDS.cancelDeleteSlot(slot.slotId),
              label: TITLE_COPY.cancelDelete,
              rect: { ...slot.cancelDeleteRect },
              style: 'text',
              hitPad: 6,
            },
          );
        } else {
          buttons.push({
            id: TITLE_BUTTON_IDS.deleteSlot(slot.slotId),
            label: TITLE_COPY.deleteSlot,
            rect: { ...slot.deleteRect },
            style: 'text',
            hitPad: 10,
          });
        }
      }
    }
    return buttons;
  }

  const layout = computeAboutLayout(width, height, insets);
  return [layout.backButton, layout.githubButton, layout.emailButton];
}
