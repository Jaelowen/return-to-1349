import { adapter, type UseCanvasResult } from '@minisheep/three-platform-adapter';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from './three-setup';
import { RoamScene, releaseObject } from './roam-scene';
import type { Finger } from './roam-input';
declare const __WALK_MODEL_URL__: string;
declare const __STREET_MODEL_URL__: string;

/** Existing native page entry, now hosting third-person street exploration. */
export class WalkPreview {
  private canvas?: UseCanvasResult;
  private renderer?: THREE.WebGLRenderer;
  private runtime=new RoamScene();
  private frame?: {cancel:()=>void};
  private requests=new Set<WechatMiniprogram.RequestTask>();
  private disposed=false;
  private visible=true;
  private ready=false;
  private error='';
  private frames=0;
  private lastStats=0;
  constructor(private update:(data:Record<string,unknown>)=>void) {}
  async initialize(page:WechatMiniprogram.Page.TrivialInstance) {
    try {
      this.canvas=await this.withTimeout(adapter.useCanvas('#audrey-canvas',page),'Canvas 查询超时',10000);
      if(this.disposed)return;
      this.renderer=new THREE.WebGLRenderer({canvas:this.canvas.canvas,antialias:true});
      this.renderer.setPixelRatio(Math.min(wx.getWindowInfo().pixelRatio,1.5));
      this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.15;
      this.renderer.debug.onShaderError=()=>this.fail(new Error('街景或角色着色器编译失败，请查看开发者工具控制台'));
      await this.resize();
      this.update({stage:'正在加载贝克兰德街景（约 59 MiB）',detail:'首次加载请稍候'});
      const street=await this.loadGLB(__STREET_MODEL_URL__);if(this.disposed)return;this.runtime.addStreet(street);
      this.update({stage:'正在加载奥黛丽与持伞动作',detail:'准备南巷出生点'});
      const character=await this.loadGLB(__WALK_MODEL_URL__);if(this.disposed)return;this.runtime.addCharacter(character);
      this.ready=true;this.update({stage:'南巷 → 街角 → 22 号',detail:'左侧摇杆移动 · 右侧拖动视角',loading:false});
      this.renderOnce();if(this.visible)this.resume();
    }catch(error){this.fail(error);}
  }
  private loadGLB(url:string) {
    return this.loadBytes(url).then(bytes=>{
      if(this.disposed)throw new Error('页面已卸载');
      const pending=new GLTFLoader().parseAsync(bytes,'');
      let expired=false;
      pending.then(gltf=>{if(this.disposed||expired)releaseObject(gltf.scene);},()=>{});
      return this.withTimeout(pending,'GLB 解析超时',90000).catch(error=>{expired=true;throw error;});
    });
  }
  private loadBytes(url:string):Promise<ArrayBuffer> {
    return new Promise((resolve,reject)=>{
      const task=wx.request({url,responseType:'arraybuffer',timeout:90000,
        success:r=>r.statusCode===200&&r.data instanceof ArrayBuffer?resolve(r.data):reject(new Error(`资源加载失败 HTTP ${r.statusCode}: ${url}`)),
        fail:e=>reject(new Error(`${e.errMsg}；模型服务地址：${url}`)),
        complete:()=>this.requests.delete(task),
      });this.requests.add(task);
    });
  }
  private async withTimeout<T>(promise:Promise<T>,message:string,ms:number) {
    let timer:ReturnType<typeof setTimeout>;
    try{return await Promise.race([promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),ms);})]);}
    finally{clearTimeout(timer!);}
  }
  private fail(error:unknown) {
    if(this.disposed)return;this.error=error instanceof Error?error.message:String(error);console.error('[Backlund roam]',this.error);
    this.update({stage:'加载或运行失败',detail:this.error,loading:false});this.pause();
  }
  private renderOnce(){if(this.renderer&&!this.disposed)this.runtime.render(this.renderer);}
  private render=(milliseconds:number)=>{
    if(!this.visible||this.disposed||!this.ready)return;
    try {
      this.runtime.tick(milliseconds/1000);this.renderOnce();this.frames++;
      const now=Date.now();
      if(now-this.lastStats>=500){
        const r=this.runtime.report();this.update({fps:(this.frames*1000/(now-this.lastStats)).toFixed(0),activeClip:r.cycle?.active||'Idle',motion:r.moving?'行走':'站立',blocked:r.blocked?'碰撞':'',position:r.position.map(v=>v.toFixed(1)).join(', ')});
        this.frames=0;this.lastStats=now;
      }
    }catch(error){this.fail(error);}
  };
  forwardEvent(event:WechatMiniprogram.TouchEvent) {
    if(!this.ready||!this.visible)return;
    const rect=this.canvas!.canvas.getBoundingClientRect();
    const local=(t: Finger):Finger=>({identifier:t.identifier,clientX:t.x??((t.clientX??t.pageX??0)-rect.left),clientY:t.y??((t.clientY??t.pageY??0)-rect.top)});
    this.runtime.controller.input.handle({type:event.type,touches:Array.from(event.touches).map(local),changedTouches:Array.from(event.changedTouches).map(local)});
  }
  resume(){this.visible=true;if(this.disposed||this.error||!this.ready||!this.canvas||this.frame)return;this.frames=0;this.lastStats=Date.now();this.frame=this.canvas.useFrame(this.render);}
  pause(){this.visible=false;this.frame?.cancel();this.frame=undefined;this.runtime.controller.input.clear();}
  async resize(){
    if(this.disposed||!this.canvas||!this.renderer)return;
    try{await this.canvas.recomputeSize();if(this.disposed)return;
      const {clientWidth:w,clientHeight:h}=this.canvas.canvas;if(w<=0||h<=0)throw new Error('Canvas 尺寸无效');
      this.renderer.setSize(w,h,false);this.runtime.resize(w,h);this.renderOnce();
    }catch(error){this.fail(error);}
  }
  report(){return {...this.runtime.report(),error:this.error,ready:this.ready,visible:this.visible,running:!!this.frame,disposed:this.disposed,modelUrl:__WALK_MODEL_URL__,streetUrl:__STREET_MODEL_URL__,render:this.renderer&&{calls:this.renderer.info.render.calls,triangles:this.renderer.info.render.triangles}};}
  dispose(){this.disposed=true;this.pause();for(const r of this.requests)r.abort();this.requests.clear();this.runtime.dispose();this.renderer?.dispose();this.renderer?.forceContextLoss();this.renderer=undefined;this.canvas=undefined;}
}
