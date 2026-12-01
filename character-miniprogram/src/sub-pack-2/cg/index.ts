import { MODEL_ASSETS } from '../../assets/model-assets';
import { VIDEO_ASSETS } from '../../assets/video-assets';
import { LocalFileCache, type LocalCacheAsset, type LocalCacheDir } from '../../helpers/local-file-cache';

type PageMode = 'opening' | 'ending';
type PagePhase = 'loading' | 'playing' | 'error' | 'ending-still';

const PORTFOLIO_URL = '/pages/index/index';
const CG_URL = '/sub-pack-2/cg/index';
const ROAM_URL = '/sub-pack-2/roam/index';
const SKIP_REVEAL_MS = 2500;
const AUTOPLAY_RETRY_MS = 1200;
const AUTOPLAY_PROMPT_MS = 800;
const FADE_OUT_MS = 350;

const PREWARM_QUEUE: { asset: LocalCacheAsset; dir: LocalCacheDir }[] = [
  { asset: MODEL_ASSETS.cathedral, dir: 'assets' },
  { asset: VIDEO_ASSETS.ending, dir: 'video' },
  { asset: MODEL_ASSETS.character, dir: 'assets' },
  { asset: MODEL_ASSETS.street, dir: 'assets' },
];

Page({
  data: {
    mode: 'opening' as PageMode,
    phase: 'loading' as PagePhase,
    videoSrc: '',
    progress: 0,
    showSkip: false,
    showTapToPlay: false,
    fadingOut: false,
    errorText: '',
  },

  cache: null as LocalFileCache | null,
  videoContext: null as WechatMiniprogram.VideoContext | null,
  skipTimer: null as ReturnType<typeof setTimeout> | null,
  playCheckTimer: null as ReturnType<typeof setTimeout> | null,
  playPromptTimer: null as ReturnType<typeof setTimeout> | null,
  fadeTimer: null as ReturnType<typeof setTimeout> | null,
  disposed: false,
  leaving: false,
  hasPlayed: false,
  prewarmStarted: false,
  prewarmFinished: false,

  onLoad(options?: Record<string, string | undefined>) {
    const mode: PageMode = options?.mode === 'ending' ? 'ending' : 'opening';
    this.disposed = false;
    this.leaving = false;
    this.hasPlayed = false;
    this.prewarmStarted = false;
    this.prewarmFinished = false;
    this.cache = new LocalFileCache();
    this.videoContext = wx.createVideoContext('cg-video', this);
    this.setData({ mode });
    void this.startFlow();
  },

  onShow() {
    if (this.data.phase === 'playing' && !this.leaving && !this.disposed) {
      this.videoContext?.play();
    }
  },

  onHide() {
    if (this.data.phase === 'playing') {
      this.videoContext?.pause();
    }
  },

  onUnload() {
    this.disposed = true;
    this.leaving = true;
    this.clearTimers();
    this.cache?.dispose();
    this.cache = null;
  },

  clearTimers() {
    if (this.skipTimer) {
      clearTimeout(this.skipTimer);
      this.skipTimer = null;
    }
    this.clearPlayTimers();
    if (this.fadeTimer) {
      clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
  },

  clearPlayTimers() {
    if (this.playCheckTimer) {
      clearTimeout(this.playCheckTimer);
      this.playCheckTimer = null;
    }
    if (this.playPromptTimer) {
      clearTimeout(this.playPromptTimer);
      this.playPromptTimer = null;
    }
  },

  async startFlow() {
    if (this.disposed || this.leaving) return;
    this.clearTimers();
    this.hasPlayed = false;
    if (!this.cache) this.cache = new LocalFileCache();

    const asset = this.data.mode === 'ending' ? VIDEO_ASSETS.ending : VIDEO_ASSETS.opening;
    this.setData({
      phase: 'loading',
      videoSrc: '',
      progress: 0,
      showSkip: false,
      showTapToPlay: false,
      fadingOut: false,
      errorText: '',
    });

    try {
      const localPath = await this.cache.ensureLocalPath(asset, 'video', progress => {
        if (!this.disposed && !this.leaving && this.data.phase === 'loading') {
          this.setData({ progress });
        }
      });
      if (this.disposed || this.leaving) return;

      this.setData({
        phase: 'playing',
        videoSrc: localPath,
        progress: 100,
      });

      this.skipTimer = setTimeout(() => {
        this.skipTimer = null;
        if (!this.disposed && !this.leaving && this.data.phase === 'playing' && !this.data.showSkip) {
          this.setData({ showSkip: true });
        }
      }, SKIP_REVEAL_MS);

      this.playCheckTimer = setTimeout(() => {
        this.playCheckTimer = null;
        if (this.disposed || this.leaving || this.hasPlayed || this.data.phase !== 'playing') return;
        this.videoContext?.play();
        this.playPromptTimer = setTimeout(() => {
          this.playPromptTimer = null;
          if (!this.disposed && !this.leaving && !this.hasPlayed && this.data.phase === 'playing') {
            this.setData({ showTapToPlay: true, showSkip: true });
          }
        }, AUTOPLAY_PROMPT_MS);
      }, AUTOPLAY_RETRY_MS);

      if (this.data.mode === 'opening' && !this.prewarmStarted) {
        this.prewarmStarted = true;
        void this.runSerialPrewarm();
      }
    } catch (error) {
      if (this.disposed || this.leaving) return;
      console.warn('[Backlund video load]', error);
      this.setData({
        phase: 'error',
        errorText: '影像加载失败，可重试或直接跳过',
      });
    }
  },

  async runSerialPrewarm() {
    for (const item of PREWARM_QUEUE) {
      if (this.disposed || this.leaving || !this.cache) break;
      try {
        await this.cache.ensureLocalPath(item.asset, item.dir);
      } catch (error) {
        if (this.disposed || this.leaving) break;
        console.warn('[Backlund prewarm]', item.asset.id, error);
      }
    }
    if (!this.disposed && !this.leaving) {
      this.prewarmFinished = true;
    }
  },

  onVideoPlay() {
    this.hasPlayed = true;
    this.clearPlayTimers();
    if (this.data.showTapToPlay) {
      this.setData({ showTapToPlay: false });
    }
  },

  onVideoEnded() {
    this.finishVideo();
  },

  onVideoError(event: WechatMiniprogram.CustomEvent) {
    if (this.disposed || this.leaving || this.data.phase !== 'playing') return;
    console.warn('[Backlund video error]', event?.detail);
    this.clearTimers();
    this.setData({
      phase: 'error',
      showTapToPlay: false,
      errorText: '影像播放异常，可重试或直接跳过',
    });
  },

  onScreenTap() {
    if (this.data.phase !== 'playing' || this.leaving) return;
    if (!this.data.showSkip) {
      this.setData({ showSkip: true });
    }
    if (this.data.showTapToPlay || !this.hasPlayed) {
      this.videoContext?.play();
    }
  },

  onSkipTap() {
    this.finishVideo();
  },

  onRetryTap() {
    if (this.leaving) return;
    void this.startFlow();
  },

  noop() {},

  finishVideo() {
    if (this.disposed || this.leaving) return;
    this.clearTimers();
    this.videoContext?.pause();

    if (this.data.mode === 'ending') {
      this.setData({
        phase: 'ending-still',
        videoSrc: '',
        showSkip: false,
        showTapToPlay: false,
        fadingOut: false,
      });
      return;
    }

    this.leaving = true;
    // Immediately abort any in-flight prewarm download and remove .part before entering roam.
    this.cache?.dispose();
    this.setData({
      fadingOut: true,
      showSkip: false,
      showTapToPlay: false,
    });

    this.fadeTimer = setTimeout(() => {
      this.fadeTimer = null;
      if (this.disposed) return;
      wx.redirectTo({
        url: ROAM_URL,
        fail: error => {
          console.warn('[Backlund route]', error.errMsg);
          this.leaving = false;
          this.cache = new LocalFileCache();
          this.setData({
            phase: 'error',
            fadingOut: false,
            errorText: '进入街景失败，请重试',
          });
        },
      });
    }, FADE_OUT_MS);
  },

  onStayInDream() {
    if (this.leaving) return;
    this.leaving = true;
    wx.navigateBack({
      fail: () => {
        wx.redirectTo({ url: ROAM_URL });
      },
    });
  },

  onReenterDream() {
    if (this.leaving) return;
    this.leaving = true;
    wx.reLaunch({ url: CG_URL });
  },

  onReturnPortfolio() {
    if (this.leaving) return;
    this.leaving = true;
    wx.reLaunch({ url: PORTFOLIO_URL });
  },

  report() {
    return {
      mode: this.data.mode,
      phase: this.data.phase,
      videoSrc: this.data.videoSrc,
      progress: this.data.progress,
      showSkip: this.data.showSkip,
      showTapToPlay: this.data.showTapToPlay,
      fadingOut: this.data.fadingOut,
      errorText: this.data.errorText,
      hasPlayed: this.hasPlayed,
      leaving: this.leaving,
      prewarmStarted: this.prewarmStarted,
      prewarmFinished: this.prewarmFinished,
      cache: this.cache?.report() ?? null,
    };
  },
});
