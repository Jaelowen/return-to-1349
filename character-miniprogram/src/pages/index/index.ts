import { WalkPreview } from '../../helpers/walk-preview';

Page({
  data: {
    stage: 'Canvas 初始化', detail: '准备 WebGL2 画布',
    activeClip: 'Idle', loops: 0, fps: '—', duration: '—', skinMeshes: 0, bones: 0, skinMotion: '—',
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
  playIdle() { this.preview?.playClip('Idle'); },
  playWalk() { this.preview?.playClip('Walk'); },
  viewFront() { this.preview?.setView('front'); },
  viewSide() { this.preview?.setView('side'); },
  viewThreeQuarter() { this.preview?.setView('threeQuarter'); },
  forwardCanvasEvent(event: WechatMiniprogram.TouchEvent) {
    this.preview?.forwardEvent(event);
  },
});
