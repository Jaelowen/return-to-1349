async function validateWalkVariants() {
  const T = await import('/three/build/three.module.js');
  const r = window.review;
  // A separate hierarchy/mixer uses the SAME exported clips and production scheduler.
  const root = r.model.clone(true), mixer = new T.AnimationMixer(root), actions = {};
  for (const [name, action] of Object.entries(r.actions)) actions[name] = mixer.clipAction(action.getClip()).setLoop(T.LoopRepeat, Infinity);
  const cycle = new r.controller.constructor(mixer, actions);
  const order = ['Walk_Swing', 'Walk_Lift', 'Walk_Outward'];
  const bones = []; root.traverse(o => { if (o.isBone) bones.push(o); });
  const canon = name => name.replace(/[^a-zA-Z0-9]/g, '');
  const isLeft = bone => /^(shoulder|upperarm|lowerarm|wrist|metacarpal|finger)/.test(canon(bone.name)) && canon(bone.name).endsWith('L');
  const leftFingers = bones.filter(b => canon(b.name).startsWith('finger') && canon(b.name).endsWith('L'));
  const wrist = bones.find(b => canon(b.name) === 'wristL');
  const prop = root.getObjectByName('Umbrella_Open');
  function snapshot() { root.updateMatrixWorld(true); return { bones: bones.map(b => b.matrixWorld.elements.slice()),
    wrist: wrist.getWorldPosition(new T.Vector3()).toArray(), fingers: leftFingers.flatMap(b => b.quaternion.toArray()), prop: prop.matrixWorld.elements.slice() }; }
  const maxError = (a,b) => Math.max(0,...a.flat(Infinity).map((x,i)=>Math.abs(x-b.flat(Infinity)[i])));
  const report = { three: T.REVISION, glbSha256: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch('/audrey-walk-variants.glb')).arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join(''),
    clips: r.report().clips, boneCount: bones.length, endpointsMaxError: 0, sharedBonesMaxError: 0, fingersMaxError: 0, gestures: {} };
  let firstBoundary, firstFingers; const swingSamples = [];
  for (const name of order) {
    mixer.stopAllAction(); actions[name].reset().play(); let start;
    for (let frame=0;frame<=96;frame++) {
      actions[name].time=frame/48;mixer.update(0);const s=snapshot();
      if (!firstFingers) firstFingers=s.fingers;
      report.fingersMaxError=Math.max(report.fingersMaxError,maxError(s.fingers,firstFingers));
      if(frame===0){start=s;if(!firstBoundary)firstBoundary=s;report.endpointsMaxError=Math.max(report.endpointsMaxError,maxError(s.bones,firstBoundary.bones));}
      if(frame===96)report.endpointsMaxError=Math.max(report.endpointsMaxError,maxError(s.bones,start.bones),maxError(s.prop,start.prop));
      if(name==='Walk_Swing')swingSamples.push(s);
      else report.sharedBonesMaxError=Math.max(report.sharedBonesMaxError,...bones.filter(b=>!isLeft(b)).map(b=>maxError(s.bones[bones.indexOf(b)],swingSamples[frame].bones[bones.indexOf(b)])));
      if(frame===48)report.gestures[name]={wrist:s.wrist};
    }
  }
  // Frame-independent timing, including a single update crossing multiple boundaries.
  mixer.stopAllAction();cycle.stop(0);cycle.start();const timeline=[];
  for(const dt of [1.99,.01,.09,.09,1.82,2,2]){cycle.update(dt);timeline.push({dt,...cycle.report()});}
  report.timeline=timeline;report.sequence=cycle.report().history.map(x=>x.clip);
  const history=cycle.report().history;
  report.boundaryIntervals=history.slice(1).map((x,i)=>x.mixerTime-history[i].mixerTime);
  report.phaseAtSwitch=history.map(x=>x.phase);
  report.partialCycleStayedSwing=timeline[0].active==='Walk_Swing';
  cycle.stop(0);cycle.start();cycle.update(6.125);
  report.largeDelta={active:cycle.report().active,phase:cycle.report().phaseSeconds,completedCycles:cycle.report().completedCycles};
  report.stopRestart=[]; report.weightSumMaxError=0;
  function checkWeights() { report.weightSumMaxError=Math.max(report.weightSumMaxError,Math.abs(Object.values(actions).reduce((sum,a)=>sum+(a.isRunning()?a.getEffectiveWeight():0),0)-1)); }
  cycle.stop(0);cycle.start();cycle.update(.07);checkWeights();cycle.stop();checkWeights();cycle.update(.03);checkWeights();cycle.start();checkWeights();
  for(let i=0;i<25;i++){cycle.update(.016);checkWeights();}
  for(const phase of [.07,.5,1.99]){
    cycle.stop(0);cycle.start();cycle.update(phase);cycle.stop();cycle.update(.4);
    const idleWeights=Object.fromEntries(Object.entries(actions).map(([n,a])=>[n,a.getEffectiveWeight()]));
    cycle.start();const restart=cycle.report();cycle.update(.35);
    report.stopRestart.push({phase,idleWeights,restart:restart.active,restartPhase:restart.phaseSeconds});
  }
  report.pass=report.boneCount===200 && report.endpointsMaxError<3e-5 && report.sharedBonesMaxError<3e-5 && report.fingersMaxError<3e-5 &&
    report.partialCycleStayedSwing && JSON.stringify(report.sequence.slice(0,5))===JSON.stringify([...order,'Walk_Swing','Walk_Lift']) &&
    report.boundaryIntervals.every(x=>Math.abs(x-2)<1e-8) && report.phaseAtSwitch.every(x=>x===0) &&
    report.largeDelta.active==='Walk_Swing' && Math.abs(report.largeDelta.phase-.125)<1e-8 && report.largeDelta.completedCycles===3 &&
    report.weightSumMaxError<1e-6 && report.stopRestart.every(x=>x.restart==='Walk_Swing'&&x.restartPhase===0&&x.idleWeights.Idle===1&&order.every(n=>x.idleWeights[n]===0));
  mixer.stopAllAction();mixer.uncacheRoot(root);window.variantsValidation=report;return report;
}
