import { WalkPreview } from '../../helpers/walk-preview';
Page({
  data: {
    stage:'Canvas 初始化',detail:'准备街景与角色',loading:true,fps:'—',activeClip:'Idle',motion:'站立',blocked:'',position:'',
  },
  preview:null as WalkPreview|null,
  onReady(){this.preview=new WalkPreview(data=>this.setData(data));void this.preview.initialize(this);},
  onShow(){this.preview?.resume();},
  onHide(){this.preview?.pause();},
  onUnload(){this.preview?.dispose();this.preview=null;},
  onResize(){void this.preview?.resize();},
  forwardCanvasEvent(event:WechatMiniprogram.TouchEvent){this.preview?.forwardEvent(event);},
});
