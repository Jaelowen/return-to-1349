import { adapter, type UseCanvasResult } from '@minisheep/three-platform-adapter';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from '../../three-setup';
import { RoamScene, releaseObject } from './roam-scene';
import type { Finger } from './roam-input';
import { RoamHud } from './roam-hud';
import { MODEL_ASSETS, type ModelAsset } from '../assets/model-assets';
import { ModelFileCache } from './model-file-cache';
import { RoamAudio } from './roam-audio';
import { SceneAudio } from './scene-audio';

/** Existing native page entry, now hosting third-person street exploration. */
export class WalkPreview {
  private canvas?: UseCanvasResult;
  private renderer?: THREE.WebGLRenderer;
  private runtime=new RoamScene();
  private hud?:RoamHud;
  private audio?:RoamAudio;
  private sceneAudio?:SceneAudio;
  private audioError='';
  private frame?: {cancel:()=>void};
  private modelFiles=new ModelFileCache();
  private disposed=false;
  private visible=true;
  private ready=false;
  private inputLocked=false;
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
      await this.runtime.loadSky();if(this.disposed)return;
      const logo=await new THREE.TextureLoader().loadAsync('/static/return-to-1349-logo.png');
      if(this.disposed){logo.dispose();return;}
      this.hud=new RoamHud(logo);this.runtime.addHud(this.hud.root);
      await this.resize();
      this.update({stage:'正在加载贝克兰德街景（约 43 MiB）',detail:'首次加载请稍候'});
      const street=await this.loadGLB(MODEL_ASSETS.street);if(this.disposed)return;this.runtime.addStreet(street);
      this.update({stage:'正在加载圣赛缪尔教堂（约 6.2 MiB）',detail:'准备教堂与双钟楼'});
      const cathedral=await this.loadGLB(MODEL_ASSETS.cathedral);if(this.disposed)return;this.runtime.addCathedral(cathedral);
      this.update({stage:'正在加载奥黛丽与持伞动作',detail:'准备南巷出生点'});
      const character=await this.loadGLB(MODEL_ASSETS.character);if(this.disposed)return;this.runtime.addCharacter(character);
      try {
        this.audio=new RoamAudio();
        // Opening weather has fog only: silence rain loops until the 3rd-clue storm cutscene brings rain.
        this.audio.setVolumes(0,0);
      }
      catch(error){this.audioError=error instanceof Error?error.message:JSON.stringify(error);console.warn('[Backlund audio]',this.audioError);}
      try { this.sceneAudio=new SceneAudio(); }
      catch(error){console.warn('[Backlund scene audio]',error instanceof Error?error.message:JSON.stringify(error));}
      if(this.disposed)return;this.runtime.onFootstep=foot=>this.audio?.step(foot);this.runtime.onStopped=()=>this.audio?.stopSteps();
      this.runtime.onDoorOpenStart=cutscene=>this.sceneAudio?.playDoorOpen(cutscene);
      this.runtime.onLockedDoorBump=()=>this.sceneAudio?.playLockedDoorBump();
      this.runtime.onAudioFrame=(dt,pos,yaw,zone)=>this.sceneAudio?.update(dt,pos,yaw,zone.insideCathedral);
      this.runtime.onStormAudioCue=cue=>{this.sceneAudio?.playStormTrack(cue);};
      this.runtime.onCathedralAudioCue=cue=>{
        if(cue==='H02') this.sceneAudio?.playStarChime();
        else if(cue==='H03') this.sceneAudio?.playAltarResonance();
      };
      this.runtime.onHallLoopOverride=gain=>this.sceneAudio?.setHallLoopOverride(gain);
      this.runtime.onRainVolumes=(street,umbrella)=>this.audio?.setVolumes(street,umbrella);
      this.runtime.onCutsceneStateChange=active=>this.sceneAudio?.setCluesSuspended(active);
      if(this.sceneAudio){
        this.sceneAudio.onStormCutsceneTrigger=clueId=>{this.runtime.triggerStormCutscene(clueId);};
        this.sceneAudio.onCathedralCutsceneTrigger=clueId=>{this.runtime.triggerCathedralCutscene(clueId);};
      }
      this.runtime.onZoneChange=zone=>{
        this.update({insideCathedral:zone.insideCathedral,nearAltar:zone.nearAltar});
        this.sceneAudio?.setInsideCathedral(zone.insideCathedral);
      };
      this.ready=true;this.update({stage:'南巷 → 街角 → 圣赛缪尔教堂',detail:'左侧摇杆移动 · 右侧拖动视角',loading:false});
      this.renderOnce();if(this.visible)this.resume();
    }catch(error){this.fail(error);}
  }
  toggleCathedralDoors(){return this.runtime.toggleCathedralDoors();}
  private loadGLB(asset:ModelAsset) {
    return this.modelFiles.load(asset).then(bytes=>{
      if(this.disposed)throw new Error('页面已卸载');
      const pending=new GLTFLoader().parseAsync(bytes,'');
      let expired=false;
      pending.then(gltf=>{if(this.disposed||expired)releaseObject(gltf.scene);},()=>{});
      return this.withTimeout(pending,'GLB 解析超时',90000).catch(error=>{expired=true;throw error;});
    });
  }
  private async withTimeout<T>(promise:Promise<T>,message:string,ms:number) {
    let timer:ReturnType<typeof setTimeout>;
    try{return await Promise.race([promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),ms);})]);}
    finally{clearTimeout(timer!);}
  }
  private fail(error:unknown) {
    if(this.disposed)return;this.error=error instanceof Error?error.message:String(error);console.error('[Backlund roam]',this.error);
    this.update({stage:'加载或运行失败',detail:this.error,error:this.error,loading:false});this.pause();
  }
  private renderOnce(){if(this.renderer&&!this.disposed)this.runtime.render(this.renderer);}
  private render=(milliseconds:number)=>{
    if(!this.visible||this.disposed||!this.ready)return;
    try {
      this.runtime.tick(milliseconds/1000);this.renderOnce();this.frames++;
      const now=Date.now();
      if(now-this.lastStats>=500){
        const fps=(this.frames*1000/(now-this.lastStats)).toFixed(0);
        this.hud?.setFps(fps);this.update({fps});
        this.frames=0;this.lastStats=now;
      }
    }catch(error){this.fail(error);}
  };
  beginEndingTransition(){
    this.inputLocked=true;
    this.runtime.suspend();
    this.sceneAudio?.setHallLoopOverride(0.15);
  }
  cancelEndingTransition(){
    this.inputLocked=false;
    this.sceneAudio?.setHallLoopOverride(null);
  }
  forwardEvent(event:WechatMiniprogram.TouchEvent) {
    if(!this.ready||!this.visible||this.inputLocked||this.runtime.cutsceneActive)return;
    const rect=this.canvas!.canvas.getBoundingClientRect();
    const local=(t: Finger):Finger=>({identifier:t.identifier,clientX:t.x??((t.clientX??t.pageX??0)-rect.left),clientY:t.y??((t.clientY??t.pageY??0)-rect.top)});
    this.runtime.controller.input.handle({type:event.type,touches:Array.from(event.touches).map(local),changedTouches:Array.from(event.changedTouches).map(local)});
  }
  resume(){this.visible=true;if(this.disposed||this.error||!this.ready||!this.canvas||this.frame)return;this.frames=0;this.lastStats=Date.now();this.audio?.resume();this.sceneAudio?.resume();this.frame=this.canvas.useFrame(this.render);}
  pause(){this.visible=false;this.frame?.cancel();this.frame=undefined;this.runtime.suspend();this.audio?.pause();this.sceneAudio?.pause();}
  async resize(){
    if(this.disposed||!this.canvas||!this.renderer)return;
    try{await this.canvas.recomputeSize();if(this.disposed)return;
      const {clientWidth:w,clientHeight:h}=this.canvas.canvas;if(w<=0||h<=0)throw new Error('Canvas 尺寸无效');
      this.renderer.setSize(w,h,false);this.runtime.resize(w,h);
      const rect=this.canvas.canvas.getBoundingClientRect(),safe=wx.getWindowInfo().safeArea;
      this.hud?.resize(w,h,{left:Math.max(0,(safe?.left??rect.left)-rect.left),top:Math.max(0,(safe?.top??rect.top)-rect.top),right:Math.max(0,rect.right-(safe?.right??rect.right)),bottom:Math.max(0,rect.bottom-(safe?.bottom??rect.bottom))});
      this.renderOnce();
    }catch(error){this.fail(error);}
  }
  report(){return {...this.runtime.report(),audio:this.audio?.report(),sceneAudio:this.sceneAudio?.report(),audioError:this.audioError,error:this.error,ready:this.ready,visible:this.visible,running:!!this.frame,disposed:this.disposed,modelUrl:MODEL_ASSETS.character.url,streetUrl:MODEL_ASSETS.street.url,cathedralUrl:MODEL_ASSETS.cathedral.url,modelRequests:this.modelFiles.records.map(r=>({...r})),hud:this.hud?.report(),viewport:this.canvas&&{rect:this.canvas.canvas.getBoundingClientRect(),width:this.canvas.canvas.clientWidth,height:this.canvas.canvas.clientHeight,cameraAspect:this.runtime.camera.aspect},render:this.renderer&&{calls:this.renderer.info.render.calls,triangles:this.renderer.info.render.triangles}};}
  dispose(){this.disposed=true;this.pause();this.audio?.dispose();this.sceneAudio?.dispose();this.modelFiles.dispose();this.runtime.dispose();this.hud=undefined;this.renderer?.dispose();this.renderer?.forceContextLoss();this.renderer=undefined;this.canvas=undefined;}
}
