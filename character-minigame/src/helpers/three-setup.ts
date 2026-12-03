import * as THREE from 'three';

const DRAW_BUFFERS_PATCHED = Symbol('wechatDefaultFbDrawBuffersPatched');

export interface DrawBuffersGlLike {
  BACK: number;
  drawBuffers?: (buffers: Iterable<number>) => void;
  [DRAW_BUFFERS_PATCHED]?: boolean;
}

/**
 * Android 微信小游戏（MagicBrush WebGL2）特有修复：
 * 主屏默认画布底层由内部 FBO 代理，Three.js 首次 setRenderTarget(null) 惰性调用
 * gl.drawBuffers([gl.BACK]) 时会触发一次 GL_INVALID_OPERATION (1282)。
 * WebGL2/GLES3 默认帧缓冲初始 drawBuffer 即为 BACK，跳过该冗余调用可保持首帧起 glError === 0。
 */
export function patchDefaultFramebufferDrawBuffers(
  gl: DrawBuffersGlLike | null | undefined,
  getRenderTarget: () => unknown,
): boolean {
  if (!gl || typeof gl.drawBuffers !== 'function' || gl[DRAW_BUFFERS_PATCHED]) {
    return false;
  }
  const origDrawBuffers = gl.drawBuffers.bind(gl);
  gl[DRAW_BUFFERS_PATCHED] = true;
  gl.drawBuffers = (buffers: Iterable<number>) => {
    const list = Array.isArray(buffers) ? buffers : Array.from(buffers);
    if (list.length === 1 && list[0] === gl.BACK && getRenderTarget() === null) {
      return;
    }
    origDrawBuffers(list);
  };
  return true;
}

export class WebGLRenderer extends THREE.WebGLRenderer {
  constructor(parameters?: THREE.WebGLRendererParameters) {
    super(parameters);
    const originSetRenderTarget = this.setRenderTarget;

    this.setRenderTarget = function (...args: Parameters<THREE.WebGLRenderer['setRenderTarget']>) {
      originSetRenderTarget.apply(this, args);
      // 微信 WebGL 特有修复：切换非默认 RenderTarget 后显式清深度缓冲，
      // 避免阴影/离屏渲染目标及 PMREM 出现深度污染或黑屏。
      if (args[0]) {
        this.clear(false, true, false);
      }
    };

    patchDefaultFramebufferDrawBuffers(
      this.getContext() as unknown as DrawBuffersGlLike | null,
      () => this.getRenderTarget(),
    );
  }
}

export * from 'three';
