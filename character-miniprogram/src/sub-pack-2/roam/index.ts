import { WalkPreview } from './helpers/walk-preview';

const ENDING_URL = '/sub-pack-2/cg/index?mode=ending';
const ENDING_FADE_MS = 450;

Page({
  data: {
    stage: 'Canvas 初始化',
    detail: '准备街景与角色',
    loading: true,
    error: '',
    fps: '—',
    insideCathedral: false,
    nearAltar: false,
    endingTransitioning: false,
  },
  preview: null as WalkPreview | null,
  endingTimer: null as ReturnType<typeof setTimeout> | null,
  onReady() {
    this.preview = new WalkPreview(data => this.setData(data));
    void this.preview.initialize(this);
  },
  onShow() {
    if (this.endingTimer) {
      clearTimeout(this.endingTimer);
      this.endingTimer = null;
    }
    if (this.data.endingTransitioning) {
      this.setData({ endingTransitioning: false });
      this.preview?.cancelEndingTransition();
    }
    this.preview?.resume();
  },
  onHide() {
    if (this.endingTimer) {
      clearTimeout(this.endingTimer);
      this.endingTimer = null;
    }
    this.preview?.pause();
  },
  onUnload() {
    if (this.endingTimer) {
      clearTimeout(this.endingTimer);
      this.endingTimer = null;
    }
    this.preview?.dispose();
    this.preview = null;
  },
  onResize() {
    void this.preview?.resize();
  },
  forwardCanvasEvent(event: WechatMiniprogram.TouchEvent) {
    this.preview?.forwardEvent(event);
  },
  onAltarTap() {
    if (!this.data.nearAltar || this.data.endingTransitioning || this.data.loading || this.data.error) return;
    this.setData({ endingTransitioning: true });
    this.preview?.beginEndingTransition();
    this.endingTimer = setTimeout(() => {
      this.endingTimer = null;
      wx.navigateTo({
        url: ENDING_URL,
        fail: error => {
          console.warn('[Backlund ending route]', error.errMsg);
          this.setData({ endingTransitioning: false });
          this.preview?.cancelEndingTransition();
        },
      });
    }, ENDING_FADE_MS);
  },
});
