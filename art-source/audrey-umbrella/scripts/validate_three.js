async function validateUmbrella() {
  const r = window.review; r.pause();
  const { model, mixer, actions } = r;
  const prop = model.getObjectByName('Umbrella_Open'), socket = prop.parent, wrist = socket.parent;
  const temporary = prop.matrixWorld.clone().identity();
  let reference, drift = 0;
  function pose() {
    model.updateMatrixWorld(true);
    model.traverse(o => { if (o.isSkinnedMesh) o.skeleton.update(); });
    const relative = temporary.copy(wrist.matrixWorld).invert().multiply(prop.matrixWorld).clone();
    if (!reference) reference = relative.clone();
    drift = Math.max(drift, ...relative.elements.map((v, i) => Math.abs(v - reference.elements[i])));
    const grip = prop.getWorldPosition(socket.position.clone());
    const axis = grip.clone().set(0, 1, 0).transformDirection(prop.matrixWorld);
    return { tilt: Math.acos(Math.max(-1, Math.min(1, axis.y))) * 180 / Math.PI, grip: grip.toArray() };
  }
  const bytes = await (await fetch('/audrey-umbrella.glb')).arrayBuffer();
  const report = { three: r.report().three, clips: r.report().clips,
    glbSha256: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).map(x => x.toString(16).padStart(2, '0')).join(''),
    actions: {}, transitions: [] };
  for (const name of ['Idle', 'Walk']) {
    mixer.stopAllAction(); actions[name].reset().play();
    let start, end; const tilts = [];
    for (let f = 0; f <= 96; f++) {
      actions[name].time = f / 48; mixer.update(0); const p = pose();
      if (!start) start = p; end = p; tilts.push(p.tilt);
    }
    const before = r.report().loops; actions[name].reset();
    for (let k = 0; k < 250; k++) mixer.update(1 / 60);
    report.actions[name] = { tiltMin: Math.min(...tilts), tiltMax: Math.max(...tilts),
      seamGripError: Math.hypot(...end.grip.map((v, i) => v - start.grip[i])), simulatedLoops: r.report().loops - before };
  }
  for (const from of ['Idle', 'Walk']) for (const phase of [0, .5, 1.5]) {
    const to = from === 'Idle' ? 'Walk' : 'Idle';
    mixer.stopAllAction(); actions[from].reset().play(); actions[from].time = phase; mixer.update(0);
    actions[to].reset().play(); actions[from].crossFadeTo(actions[to], .4, false);
    const values = [];
    for (let k = 0; k <= 24; k++) { if (k) mixer.update(1 / 60); values.push(pose().tilt); }
    report.transitions.push({ from, to, phase, samples: values.length, tiltStart: values[0], tiltEnd: values.at(-1), finite: values.every(Number.isFinite) });
  }
  report.palmRelativeMatrixMaxDrift = drift; report.boneParent = socket.name;
  report.pass = drift < .00002 && Object.values(report.actions).every(x => x.seamGripError < .00002 && x.simulatedLoops >= 2) && report.transitions.every(x => x.finite);
  window.umbrellaValidation = report; r.play('Idle', 0); r.play('Walk', 0); r.resume(); return report;
}
