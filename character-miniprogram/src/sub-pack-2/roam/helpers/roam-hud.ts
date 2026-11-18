import * as THREE from '../../three-setup';

export type SafeInsets = { left:number; top:number; right:number; bottom:number };

/** Drawn inside the existing WebGL HUD, so neither label can intercept a touch. */
export class RoamHud {
  readonly root = new THREE.Group();
  private logo: THREE.Mesh;
  private fps: THREE.Mesh;
  private label = wx.createOffscreenCanvas({type:'2d',width:192,height:48});
  private context: CanvasRenderingContext2D;
  private fpsTexture: THREE.CanvasTexture;
  private ratio: number;
  private layout = {logo:{x:0,y:0,width:120,height:0},fps:{right:0,bottom:0,width:64,height:16}};
  private text = '— FPS';
  private updates = 0;
  constructor(texture: THREE.Texture) {
    texture.colorSpace=THREE.SRGBColorSpace;
    this.ratio=texture.image.width/texture.image.height;
    const material=(map:THREE.Texture)=>new THREE.MeshBasicMaterial({map,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
    this.logo=new THREE.Mesh(new THREE.PlaneGeometry(1,1),material(texture));
    this.label.width=192;this.label.height=48;
    const context=this.label.getContext('2d');
    if(!context)throw new Error('FPS 文字画布初始化失败');
    this.context=context;
    this.fpsTexture=new THREE.CanvasTexture(this.label as unknown as HTMLCanvasElement);
    this.fpsTexture.colorSpace=THREE.SRGBColorSpace;
    this.fpsTexture.generateMipmaps=false;this.fpsTexture.minFilter=THREE.LinearFilter;
    this.fps=new THREE.Mesh(new THREE.PlaneGeometry(1,1),material(this.fpsTexture));
    this.logo.renderOrder=10;this.fps.renderOrder=11;
    this.root.add(this.logo,this.fps);this.setFps('—');
  }
  resize(width:number,height:number,safe:SafeInsets) {
    const logoWidth=Math.min(120,Math.max(1,width-safe.left-safe.right-32));
    const logoHeight=logoWidth/this.ratio;
    const x=safe.left+16,y=safe.top+14;
    this.logo.scale.set(logoWidth,logoHeight,1);
    this.logo.position.set(x+logoWidth/2,height-y-logoHeight/2,0);
    const right=safe.right+12,bottom=safe.bottom+12;
    this.fps.scale.set(64,16,1);this.fps.position.set(width-right-32,bottom+8,0);
    this.layout={logo:{x,y,width:logoWidth,height:logoHeight},fps:{right,bottom,width:64,height:16}};
  }
  setFps(value:string) {
    this.text=`${value} FPS`;this.updates++;
    const c=this.context;
    c.clearRect(0,0,192,48);c.font='36px sans-serif';c.textAlign='right';c.textBaseline='middle';
    c.fillStyle='#f5ebd6';c.shadowColor='rgba(10,20,25,0.85)';c.shadowBlur=4;
    c.fillText(this.text,186,24);this.fpsTexture.needsUpdate=true;
  }
  report(){return {layout:this.layout,text:this.text,updates:this.updates,touchBlockingElements:0};}
}
