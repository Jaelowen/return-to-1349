import { Vector3 } from 'three';
import { RoamInput } from './roam-input';
import { RoamWorld } from './roam-world';

export const ROAM_SETTINGS = {
  speed: 3, walkTimeScale: 2.4, turnSpeed: 10, distance: 4.2, targetHeight: 1.45,
  minPitch: -65 * Math.PI / 180, maxPitch: 65 * Math.PI / 180,
  lookSensitivity: 2.8, radius: .27,
};
export class RoamController {
  readonly world = new RoamWorld();
  readonly input = new RoamInput((dx,dy) => {
    this.yaw = Math.atan2(Math.sin(this.yaw-dx*ROAM_SETTINGS.lookSensitivity),Math.cos(this.yaw-dx*ROAM_SETTINGS.lookSensitivity));
    this.pitch = Math.max(ROAM_SETTINGS.minPitch,Math.min(ROAM_SETTINGS.maxPitch,this.pitch+dy*ROAM_SETTINGS.lookSensitivity));
  });
  readonly position = new Vector3(-2.9,.16,14);
  readonly cameraPosition = new Vector3();
  readonly target = new Vector3();
  yaw = 0; // Back offset +Z, looking north (-Z), behind a character facing -Z.
  pitch = 18*Math.PI/180;
  heading = Math.PI;
  moving = false;
  blocked = false;
  actualSpeed = 0;
  private cameraDistance = ROAM_SETTINGS.distance;
  get distance() { return this.cameraDistance; }
  constructor() { this.position.y=this.world.ground(this.position.x,this.position.z)??.16;this.updateCamera(0,true); }
  step(seconds: number) {
    // Drop excessive stall time rather than teleport after a suspended frame.
    const dt=Math.max(0,Math.min(seconds,.1)),oldX=this.position.x,oldZ=this.position.z;
    const {x,y}=this.input.move,s=Math.sin(this.yaw),c=Math.cos(this.yaw);
    this.blocked=this.world.move(this.position,(x*c-y*s)*ROAM_SETTINGS.speed*dt,(-x*s-y*c)*ROAM_SETTINGS.speed*dt,ROAM_SETTINGS.radius);
    const dx=this.position.x-oldX,dz=this.position.z-oldZ;
    this.actualSpeed=dt>0?Math.hypot(dx,dz)/dt:0;
    this.moving=this.actualSpeed>.015;
    if(this.moving) {
      const desired=Math.atan2(dx,dz),angle=Math.atan2(Math.sin(desired-this.heading),Math.cos(desired-this.heading));
      this.heading+=angle*(1-Math.exp(-ROAM_SETTINGS.turnSpeed*dt));
    }
    this.updateCamera(dt);
  }
  private updateCamera(dt: number,snap=false) {
    this.target.copy(this.position);this.target.y+=ROAM_SETTINGS.targetHeight;
    const horizontal=Math.cos(this.pitch)*ROAM_SETTINGS.distance;
    const desired=new Vector3(this.target.x+Math.sin(this.yaw)*horizontal,this.target.y+Math.sin(this.pitch)*ROAM_SETTINGS.distance,this.target.z+Math.cos(this.yaw)*horizontal);
    const safe=ROAM_SETTINGS.distance*this.world.cameraFraction(this.target,desired);
    // Retract immediately; ease back out after clearing an obstacle.
    this.cameraDistance=snap||safe<this.cameraDistance?safe:this.cameraDistance+(safe-this.cameraDistance)*(1-Math.exp(-5*dt));
    this.cameraPosition.copy(desired).sub(this.target).multiplyScalar(this.cameraDistance/ROAM_SETTINGS.distance).add(this.target);
    const floor=this.world.ground(this.cameraPosition.x,this.cameraPosition.z,this.target.y);
    if(floor!==undefined)this.cameraPosition.y=Math.max(this.cameraPosition.y,floor+.2);
  }
  restorePose(pose: { position: [number, number, number]; heading: number; yaw: number; pitch: number }) {
    this.position.set(pose.position[0], pose.position[1], pose.position[2]);
    this.heading = pose.heading;
    this.yaw = pose.yaw;
    this.pitch = pose.pitch;
    this.input.clear();
    this.moving = false;
    this.actualSpeed = 0;
    this.updateCamera(0, true);
  }
  report() { return {position:this.position.toArray(),heading:this.heading,yaw:this.yaw,pitch:this.pitch,moving:this.moving,blocked:this.blocked,actualSpeed:this.actualSpeed,camera:this.cameraPosition.toArray(),cameraDistance:this.cameraDistance,input:this.input.report()}; }
}
