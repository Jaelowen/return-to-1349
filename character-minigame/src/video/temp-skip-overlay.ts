import * as THREE from '../helpers/three-setup';

export interface SkipButtonRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Minimal temporary skip button overlay for Phase 3 video verification only.
 * Uses a secondary 2D Canvas -> Three.js CanvasTexture orthographic quad (never touches
 * the main WebGL2 canvas's 2D context) and will be replaced by Phase 4's formal OverlayHud.
 */
export class Phase3TempSkipOverlay {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private readonly texture: THREE.CanvasTexture;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly mesh: THREE.Mesh;

  private width = 1;
  private height = 1;
  private rect: SkipButtonRect = { x: 20, y: 18, width: 88, height: 34 };
  private disposed = false;

  constructor(width: number, height: number) {
    const canvas = this.createOffscreen2DCanvas(176, 68);
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (ctx) {
      ctx.clearRect(0, 0, 176, 68);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
      ctx.fillRect(0, 0, 176, 68);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 174, 66);
      ctx.fillStyle = '#ffffff';
      ctx.font = '26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('跳过', 88, 35);
    }

    this.texture = new THREE.CanvasTexture(canvas as unknown as HTMLCanvasElement);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;

    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.resize(width, height);
  }

  private createOffscreen2DCanvas(w: number, h: number): WechatMinigame.Canvas {
    const rawWx = wx as typeof wx & {
      createOffscreenCanvas?: (opts: { type: '2d'; width: number; height: number }) => WechatMinigame.Canvas;
    };
    const canvas =
      typeof rawWx.createOffscreenCanvas === 'function'
        ? rawWx.createOffscreenCanvas({ type: '2d', width: w, height: h })
        : wx.createCanvas();
    canvas.width = w;
    canvas.height = h;
    return canvas;
  }

  get buttonRect(): SkipButtonRect {
    return { ...this.rect };
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.camera.left = 0;
    this.camera.right = this.width;
    this.camera.top = this.height;
    this.camera.bottom = 0;
    this.camera.updateProjectionMatrix();

    // Top-left minimal skip pill in logical screen coordinates (top-down y)
    this.rect = { x: 20, y: 18, width: 88, height: 34 };
    const cx = this.rect.x + this.rect.width * 0.5;
    const cy = this.height - (this.rect.y + this.rect.height * 0.5);
    this.mesh.position.set(cx, cy, 0);
    this.mesh.scale.set(this.rect.width, this.rect.height, 1);
  }

  hitTest(clientX: number, clientY: number): boolean {
    const pad = 10;
    return (
      clientX >= this.rect.x - pad &&
      clientX <= this.rect.x + this.rect.width + pad &&
      clientY >= this.rect.y - pad &&
      clientY <= this.rect.y + this.rect.height + pad
    );
  }

  render(renderer: THREE.WebGLRenderer): void {
    if (this.disposed) return;
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = prevAutoClear;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.texture.dispose();
    this.material.dispose();
    this.geometry.dispose();
    this.scene.clear();
  }
}
