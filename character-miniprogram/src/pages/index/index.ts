import { WalkPreview } from '../../helpers/walk-preview';

Page({
  data: {
    stage: 'Canvas 初始化', detail: '准备 WebGL2 画布',
    loops: 0, fps: '—', duration: '—', skinMeshes: 0, bones: 0, skinMotion: '—',
  },
  preview: null as WalkPreview | null,
  onReady() {
    this.preview = new WalkPreview((data) => this.setData(data));
    this.preview.initialize(this);
  },
  onShow() { this.preview?.resume(); },
  onHide() { this.preview?.pause(); },
  onUnload() { this.preview?.dispose(); this.preview = null; },
  onResize() { this.preview?.resize(); },
  forwardCanvasEvent(event: WechatMiniprogram.TouchEvent) {
    this.preview?.forwardEvent(event);
  },
});
