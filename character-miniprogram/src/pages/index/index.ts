const WORK_CG_URL = '/sub-pack-2/cg/index';
const GITHUB_URL = 'https://github.com/Jaelowen/return-to-1349';
const AUTHOR_EMAIL = 'jaelowenliu@gmail.com';
const NAV_LOCK_MS = 1200;

Page({
  data: {
    aboutOpen: false,
    navigating: false,
  },

  navResetTimer: null as ReturnType<typeof setTimeout> | null,
  lastCopied: null as string | null,

  onShow() {
    this.clearNavLock();
  },

  onHide() {
    this.clearNavTimer();
  },

  onUnload() {
    this.clearNavTimer();
  },

  clearNavTimer() {
    if (this.navResetTimer) {
      clearTimeout(this.navResetTimer);
      this.navResetTimer = null;
    }
  },

  clearNavLock() {
    this.clearNavTimer();
    if (this.data.navigating) {
      this.setData({ navigating: false });
    }
  },

  triggerLightHaptic() {
    try {
      wx.vibrateShort({
        type: 'light',
        fail: () => {},
      });
    } catch {
      // Ignore environments without haptic support.
    }
  },

  onOpenWork() {
    if (this.data.navigating || this.data.aboutOpen) return;
    this.setData({ navigating: true });
    this.triggerLightHaptic();

    this.clearNavTimer();
    this.navResetTimer = setTimeout(() => {
      this.navResetTimer = null;
      if (this.data.navigating) {
        this.setData({ navigating: false });
      }
    }, NAV_LOCK_MS);

    wx.navigateTo({
      url: WORK_CG_URL,
      fail: error => {
        console.warn('[Portfolio route]', error?.errMsg ?? error);
        this.clearNavLock();
      },
    });
  },

  onOpenAbout() {
    if (this.data.aboutOpen || this.data.navigating) return;
    this.triggerLightHaptic();
    this.setData({ aboutOpen: true });
  },

  onCloseAbout() {
    if (!this.data.aboutOpen) return;
    this.setData({ aboutOpen: false });
  },

  onCopyGithub() {
    this.copyText(GITHUB_URL);
  },

  onCopyEmail() {
    this.copyText(AUTHOR_EMAIL);
  },

  copyText(text: string) {
    this.triggerLightHaptic();
    wx.setClipboardData({
      data: text,
      success: () => {
        this.lastCopied = text;
        wx.showToast({
          title: '已复制',
          icon: 'none',
          duration: 1500,
        });
      },
      fail: error => {
        console.warn('[Portfolio copy]', error?.errMsg ?? error);
      },
    });
  },

  noop() {},

  report() {
    return {
      page: 'portfolio',
      aboutOpen: this.data.aboutOpen,
      navigating: this.data.navigating,
      lastCopied: this.lastCopied,
    };
  },
});
