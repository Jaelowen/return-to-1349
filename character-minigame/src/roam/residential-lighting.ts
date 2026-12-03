import * as THREE from '../helpers/three-setup';
import data from '../assets/residential-windows.json';
import { NIGHT } from './rainy-night-settings';
type WindowSource={id:string;zone:string;position:THREE.Vector3;distance:number};

/** All selected windows stay emissive; four reusable lights illuminate nearby facades. */
export class ResidentialLighting {
  private sources:WindowSource[] = data.windows.map(w=>({id:w.id,zone:w.zone,
    position:new THREE.Vector3().fromArray(w.position).addScaledVector(new THREE.Vector3().fromArray(w.normal),.22),distance:Infinity}));
  private slots: {light:THREE.PointLight;source:WindowSource|undefined;fade:number}[]=[];
  private candidates: WindowSource[]=[];
  constructor(root:THREE.Group) {
    const settings=NIGHT.windows;
    const material=new THREE.MeshStandardMaterial({color:settings.paneColor,emissive:settings.emission,
      emissiveIntensity:settings.emissionIntensity,roughness:.6});
    const panes=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),material,data.windows.length);
    panes.name='Additional occupied residential windows';
    const transform=new THREE.Object3D(),normal=new THREE.Vector3(),front=new THREE.Vector3(0,0,1);
    data.windows.forEach((w,i)=>{
      transform.position.fromArray(w.position);normal.fromArray(w.normal);transform.quaternion.setFromUnitVectors(front,normal);
      transform.scale.set(w.width,w.height,1);transform.updateMatrix();panes.setMatrixAt(i,transform.matrix);
    });
    panes.computeBoundingSphere();root.add(panes);
    // Also give the existing near-route occupied windows their own light sources.
    this.sources.push({id:'existing-west-ground',zone:'west',position:new THREE.Vector3(-20.9,1.95,-6.35),distance:Infinity},
      {id:'existing-south-shop',zone:'south',position:new THREE.Vector3(-3.1,2.05,10.08),distance:Infinity});
    for(let i=0;i<settings.maxLights;i++){
      const light=new THREE.PointLight(0xffc085,0,settings.range,2);light.name=`Residential window pool ${i+1}`;
      root.add(light);this.slots.push({light,source:undefined,fade:0});
    }
  }
  update(dt:number,player:THREE.Vector3) {
    const settings=NIGHT.windows;this.candidates.length=0;
    for(const source of this.sources){source.distance=source.position.distanceTo(player);if(source.distance<settings.fadeEnd)this.candidates.push(source);}
    this.candidates.sort((a,b)=>a.distance-b.distance);this.candidates.length=Math.min(settings.maxLights,this.candidates.length);
    const alpha=1-Math.exp(-6*dt);
    for(const slot of this.slots){
      let wanted=!!slot.source&&this.candidates.includes(slot.source);
      if(!wanted&&slot.fade<.015){
        slot.source=this.candidates.find(s=>!this.slots.some(other=>other.source===s));
        if(slot.source)slot.light.position.copy(slot.source.position);
        wanted=!!slot.source;
      }
      slot.fade+=(Number(wanted)-slot.fade)*alpha;
      const d=slot.source?.distance??settings.fadeEnd;
      const t=THREE.MathUtils.clamp((d-settings.fadeStart)/(settings.fadeEnd-settings.fadeStart),0,1);
      slot.light.intensity=settings.power*slot.fade*(1-t*t*(3-2*t));
    }
  }
  report(){return {addedLitWindows:data.windows.length,windowSources:this.sources.length,maxWindowLights:this.slots.length,
    zones:Object.fromEntries(['south','north','east','west'].map(zone=>[zone,data.windows.filter(w=>w.zone===zone).length])),
    activeWindows:this.slots.filter(s=>s.light.intensity>.02).map(s=>({id:s.source?.id,intensity:s.light.intensity,position:s.light.position.toArray()}))};}
}
