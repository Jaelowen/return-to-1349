import data from '../assets/backlund-collision.json';
type Point = { x: number; z: number };
type Plane = { x: number; z: number; d: number };
type Solid = { name: string; top: number; planes: Plane[]; toggleable?: boolean; disabled?: boolean };
const EPS = 1e-7;

/** Convex footprint sweeps: continuous collision, followed by tangential sliding. */
export class RoamWorld {
  readonly sourceHash = data.sha256;
  readonly cathedralHash = (data as { cathedralSha256?: string }).cathedralSha256 ?? '';
  readonly solids: Solid[] = data.solids.map(s => {
    let points = s.points;
    const area = points.reduce((a,p,i) => { const q=points[(i+1)%points.length]; return a+p[0]*q[1]-q[0]*p[1]; },0);
    if (area < 0) points = [...points].reverse();
    return {
      name: s.name,
      top: s.top,
      toggleable: (s as { toggleable?: boolean }).toggleable === true,
      disabled: false,
      planes: points.map((p,i) => {
        const q=points[(i+1)%points.length], dx=q[0]-p[0], dz=q[1]-p[1], len=Math.hypot(dx,dz);
        const x=dz/len,z=-dx/len; return { x,z,d:x*p[0]+z*p[1] };
      }),
    };
  });
  private floorGrid = new Map<string, number[]>();
  constructor() {
    data.floors.forEach((t,i) => {
      for(let x=Math.floor(Math.min(t[0],t[3],t[6])/4);x<=Math.floor(Math.max(t[0],t[3],t[6])/4);x++)
        for(let z=Math.floor(Math.min(t[2],t[5],t[8])/4);z<=Math.floor(Math.max(t[2],t[5],t[8])/4);z++) {
          const key=`${x},${z}`, cell=this.floorGrid.get(key)||[];cell.push(i);this.floorGrid.set(key,cell);
        }
    });
  }
  setCathedralDoorsOpen(open: boolean): boolean {
    let changed = false;
    for (const s of this.solids) {
      if (!s.toggleable) continue;
      if (!!s.disabled !== open) { s.disabled = open; changed = true; }
    }
    return changed;
  }
  ground(x: number,z: number,ceiling = 1.5): number | undefined {
    let highest: number | undefined;
    for(const i of this.floorGrid.get(`${Math.floor(x/4)},${Math.floor(z/4)}`)||[]) {
      const t=data.floors[i], ax=t[0],az=t[2],bx=t[3],bz=t[5],cx=t[6],cz=t[8];
      if(t[1]>ceiling+EPS)continue;
      const det=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
      const u=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/det;
      const v=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/det;
      if(u>=-EPS&&v>=-EPS&&u+v<=1+EPS) highest=Math.max(highest??-Infinity,t[1]);
    }
    return highest;
  }
  private sweep(s: Solid,p: Point,delta: Point,radius: number) {
    let enter=-Infinity,exit=Infinity,normal: Plane|undefined;
    for(const n of s.planes) {
      const distance=n.x*p.x+n.z*p.z-n.d-radius, speed=n.x*delta.x+n.z*delta.z;
      if(Math.abs(speed)<EPS) { if(distance>EPS)return; continue; }
      const t=-distance/speed;
      if(speed<0) { if(t>enter){enter=t;normal=n;} } else exit=Math.min(exit,t);
      if(enter>exit+EPS)return;
    }
    if(enter>=-EPS&&enter<=1&&exit>EPS&&normal)return {time:Math.max(0,enter),normal};
  }
  move(position: {x:number;y:number;z:number},dx: number,dz: number,radius=.27) {
    let p={x:position.x,z:position.z}, remaining={x:dx,z:dz}, blocked=false;
    // Substeps also constrain ground-height changes at kerbs/steps; sweeps prevent thin-wall tunnelling.
    const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.08));
    let y=position.y;
    for(let step=0;step<count;step++) {
      remaining={x:dx/count,z:dz/count};
      for(let iteration=0;iteration<5;iteration++) {
        let nearest: ReturnType<RoamWorld['sweep']>;
        for(const solid of this.solids) {
          if(solid.disabled||solid.top<y+.3)continue;
          const hit=this.sweep(solid,p,remaining,radius);
          if(hit&&(!nearest||hit.time<nearest.time))nearest=hit;
        }
        if(!nearest) { p={x:p.x+remaining.x,z:p.z+remaining.z};break; }
        blocked=true;
        const travel=Math.max(0,nearest.time-1e-5);
        p.x+=remaining.x*travel;p.z+=remaining.z*travel;
        remaining.x*=1-travel;remaining.z*=1-travel;
        const into=remaining.x*nearest.normal.x+remaining.z*nearest.normal.z;
        if(into<0){remaining.x-=into*nearest.normal.x;remaining.z-=into*nearest.normal.z;}
        if(Math.hypot(remaining.x,remaining.z)<1e-7)break;
      }
      const floor=this.ground(p.x,p.z,y+.24);
      if(floor===undefined) { blocked=true;break; }
      position.x=p.x;position.z=p.z;y=floor;position.y=y;
    }
    return blocked;
  }
  /** Swept camera sphere against the same solid prisms. Preserve yaw/pitch when shortened. */
  cameraFraction(from: {x:number;y:number;z:number},to: {x:number;y:number;z:number},radius=.18) {
    let fraction=1;
    for(const s of this.solids) {
      if(s.disabled)continue;
      let enter=0,exit=1;
      const planes=[...s.planes.map(n=>({d:n.d+radius,a:n.x,b:0,c:n.z})),
        {d:s.top+radius,a:0,b:1,c:0},{d:radius,a:0,b:-1,c:0}];
      for(const n of planes) {
        const dist=n.a*from.x+n.b*from.y+n.c*from.z-n.d;
        const speed=n.a*(to.x-from.x)+n.b*(to.y-from.y)+n.c*(to.z-from.z);
        if(Math.abs(speed)<EPS) { if(dist>0){enter=2;break;}continue; }
        const t=-dist/speed;
        if(speed<0)enter=Math.max(enter,t);else exit=Math.min(exit,t);
      }
      if(enter<=exit&&exit>=0&&enter<=1)fraction=Math.min(fraction,Math.max(0,enter-.015));
    }
    return fraction;
  }
}
