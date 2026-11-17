async () => {
 const {Box3}=await import('three');
 const {runtime:r}=window.roam;window.roam.setPaused(true);const c=r.controller,i=c.input;
 const checks=[];const check=(name,ok)=>{if(!ok)throw Error(name);checks.push({name,passed:true})};
 const near=(a,b,e=1e-5)=>Math.abs(a-b)<e;
 const f=(identifier,x,y)=>({identifier,clientX:x,clientY:y});
 const ev=(type,touches,changedTouches)=>i.handle({type,touches,changedTouches});
 i.clear();i.resize(innerWidth,innerHeight);c.position.set(-2.9,.16,14);c.yaw=0;c.pitch=Math.PI/10;c.heading=Math.PI;r.tick(.016);
 check('Shoe soles align to actual pavement height',near(new Box3().setFromObject(r.character,true).min.y,c.position.y,.001));
 let l=f(1,100,innerHeight-80),q=f(2,innerWidth*.8,innerHeight*.45);ev('touchstart',[l],[l]);l=f(1,100,innerHeight-140);ev('touchmove',[l],[l]);
 for(let n=0;n<150;n++)r.tick(1/60);
 check('Actual GLB Walk_Swing advances to Walk_Lift after full cycle',r.report().cycle.active==='Walk_Lift');
 check('Actual GLB playing walk because actual displacement is nonzero',r.report().moving&&r.report().cycle.walking);
 ev('touchstart',[l,q],[q]);const old=c.position.clone();q=f(2,q.clientX-80,q.clientY);ev('touchmove',[l,q],[q]);r.tick(1/60);check('Held-up joystick responds to new yaw on next frame',c.position.x<old.x);
 const yaw=c.yaw;ev('touchend',[l],[q]);for(let n=0;n<20;n++)r.tick(1/60);check('Right release preserves yaw while walking',near(c.yaw,yaw)&&c.moving);
 q=f(3,innerWidth*.8,innerHeight*.45);ev('touchstart',[l,q],[q]);ev('touchend',[q],[l]);const stop=c.position.clone(),heading=c.heading;q=f(3,q.clientX+40,q.clientY+20);ev('touchmove',[q],[q]);for(let n=0;n<25;n++)r.tick(1/60);
 check('Left release stops real GLB into Idle while camera still rotates',c.position.distanceTo(stop)<1e-6&&near(c.heading,heading)&&!near(c.yaw,yaw)&&r.report().cycle.active==='Idle');
 check('Idle blend reaches full effective weight',near(r.mixer.clipAction(r.mixer._actions.find(a=>a.getClip().name==='Idle').getClip()).getEffectiveWeight(),1));
 ev('touchcancel',[],[q]);i.clear();c.position.set(-2.9,.16,10);c.yaw=Math.PI/2;i.move.y=1;
 for(let n=0;n<120;n++)r.tick(1/60);check('Actual GLB returns to Idle when wall fully blocks displacement',c.blocked&&!c.moving&&r.report().cycle.active==='Idle');
 i.move.x=.707;i.move.y=.707;c.yaw=0;for(let n=0;n<60;n++)r.tick(1/60);check('Real animation resumes while sliding',c.moving&&r.report().cycle.walking);
 i.clear();c.position.set(-2.9,.16,14);c.heading=Math.PI;c.yaw=0;c.pitch=Math.PI/10;
 let samples=0;
 for(const [x,z] of [[-2.9,3.3],[-9.7,3.3],[-9.7,-4.9],[-10.52,-5.18]]) {
  for(let n=0;n<2200;n++) {
   const dx=x-c.position.x,dz=z-c.position.z,d=Math.hypot(dx,dz);if(d<.04)break;
   i.move.x=dx/d;i.move.y=-dz/d;r.tick(1/60);samples++;
   checkFinite(r.scene);
   for(const s of c.world.solids)if(s.planes.every(p=>p.x*c.position.x+p.z*c.position.z<p.d+.2699))throw Error('Penetrated '+s.name);
  }
  check(`Reached route waypoint ${x}, ${z}`,Math.hypot(c.position.x-x,c.position.z-z)<.05);
 }
 i.clear();for(let n=0;n<25;n++)r.tick(1/60);c.yaw=Math.PI;c.pitch=.15;for(let n=0;n<100;n++)r.tick(1/60);
 r.render(window.roam.renderer);
 const goal=r.report();
 check('Character and umbrella skeleton stay finite throughout route',samples>1000);
 const report={testedAt:new Date().toISOString(),kind:'Browser r172, real GLBs and shared production runtime; synthetic touch IDs',checks,samples,goal,phoneValidation:'Pending user'};
 window.roamValidation=report;return report;
 function checkFinite(root){root.updateMatrixWorld(true);root.traverse(o=>{if(!o.matrixWorld.elements.every(Number.isFinite))throw Error('Nonfinite '+o.name)})}
}
