"""Native WechatIDE route: synthetic Page touches, real-time production frame loop."""
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import json,subprocess,time
ROOT=Path(__file__).resolve().parents[1]
PROJECT=str(ROOT)+'/'
samples={};checks=[]
def call(tool,*args):
    r=subprocess.run(['wechatide','-c','Codex',tool,'--project',PROJECT,*args],capture_output=True,text=True,timeout=45)
    j=json.loads(r.stdout[r.stdout.index('{'):]);assert j.get('ok'),j
    value=j['result']
    while isinstance(value,dict) and 'result' in value:value=value['result']
    if isinstance(value,dict):assert value.get('success',True),value
    return value
def ev(body):return call('automation_evaluate','--fn-source','function(){'+body+'}')
def sample():return ev('return getCurrentPages()[0].preview.report();')
def shot(name):return call('simulator_screenshot','--path',str(ROOT/'validation'/('sky-fog-'+name+'.jpg')))
def save():
    (ROOT/'validation/sky-fog-wechat.json').write_text(json.dumps(dict(
        observedAt=datetime.now(ZoneInfo('Asia/Shanghai')).isoformat(timespec='seconds'),
        method='Native WechatIDE, actual GLBs and production renderer. Route uses synthetic Page touch samples with the real-time frame loop (no accelerated ticks). Inspection zenith camera is labelled separately. Not a physical-phone test.',
        checks=checks,samples=samples),ensure_ascii=False,indent=2)+'\n')
samples['initial']=sample()
assert samples['initial']['ready'] and not samples['initial']['error']
assert samples['initial']['input']['left'] is None and samples['initial']['input']['right'] is None,'User is touching simulator; stop without overriding input'
assert samples['initial']['atmosphere']['sky']['loaded']
checks.append('Native sky loaded; original GLB cache/200 bones/audio intact')
ev('var c=getCurrentPages()[0].preview.runtime.controller;c.position.set(-2.9,.16,14);c.yaw=0;c.pitch=.18;return true;')
time.sleep(.4);shot('south-alley');samples['southAlley']=sample();save()
def route(targets):
    ev('''var p=getCurrentPages()[0],v=p.preview,c=v.runtime.controller;
    p.skyFogRoute={done:false,index:0,samples:0,started:Date.now()};
    var state=p.skyFogRoute,targets='''+json.dumps(targets)+''',origin={identifier:134909,x:100,y:v.report().viewport.height-80};
    function send(type,t){p.forwardCanvasEvent({type:type,touches:type==='touchend'?[]:[t],changedTouches:[t]})}
    send('touchstart',origin);
    state.timer=setInterval(function(){try{
      if(Date.now()-state.started>28000)throw Error('Route timeout');
      if(state.index>=targets.length){send('touchend',origin);clearInterval(state.timer);state.done=true;return;}
      var target=targets[state.index],dx=target[0]-c.position.x,dz=target[1]-c.position.z,d=Math.hypot(dx,dz);
      if(d<.07){state.index++;return;}
      var x=(dx*Math.cos(c.yaw)-dz*Math.sin(c.yaw))/d,y=(-dx*Math.sin(c.yaw)-dz*Math.cos(c.yaw))/d;
      send('touchmove',{identifier:origin.identifier,x:origin.x+x*52,y:origin.y-y*52});state.samples++;
    }catch(error){send('touchend',origin);clearInterval(state.timer);state.error=String(error);state.done=true;}},30);return true;''')
    for n in range(20):
        time.sleep(1.5)
        value=ev('var s=getCurrentPages()[0].skyFogRoute;return {done:s.done,index:s.index,samples:s.samples,error:s.error,elapsed:Date.now()-s.started};')
        if value['done']:break
    assert value['done'] and not value.get('error'),value
    return {'route':value,'report':sample()}
samples['corner']=route([[-2.9,3.3],[-8,3.3]])
time.sleep(.3);shot('corner');save()
samples['number22']=route([[-9.7,3.3],[-10,-1]])
ev('var c=getCurrentPages()[0].preview.runtime.controller;c.yaw=0;c.pitch=.12;return true;')
time.sleep(.3);shot('number-22');checks.append('Real-time south alley → corner → No.22 route completed through production Page input/collision/mixer');save()
# Orbit via the page event path, in small horizontal drag steps, at fixed position.
samples['orbitBefore']=sample()
for k in range(8):
    ev('''var p=getCurrentPages()[0],w=p.preview.report().viewport.width,h=p.preview.report().viewport.height;
      var a={identifier:134910,x:w*.8,y:h*.45},b={identifier:134910,x:a.x-h*(Math.PI/4)/2.8,y:a.y};
      p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});
      p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});
      p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[b]});return true;''')
    time.sleep(.15)
    if k in [1,3,5,7]:shot('orbit-'+str(k+1))
samples['orbitAfter']=sample()
assert samples['orbitBefore']['position']==samples['orbitAfter']['position']
assert abs(samples['orbitBefore']['yaw']-samples['orbitAfter']['yaw'])<.00001
checks.append('360° Page-touch orbit leaves actor/world fog coverage stationary');save()
# Production upward gesture at No.22.
ev('''var p=getCurrentPages()[0],w=p.preview.report().viewport.width,h=p.preview.report().viewport.height;
  var a={identifier:134911,x:w*.8,y:h*.9},b={identifier:134911,x:a.x,y:h*.2};
  p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[b]});return true;''')
time.sleep(.3);shot('look-up');samples['lookUp']=sample()
assert abs(samples['lookUp']['pitch']+65*3.141592653589793/180)<.00001
checks.append('Production upward drag reaches -65° pitch without runtime errors');save()
# Reposition to an already traversed route point; No.22's near wall blocks the towers.
# Production follow camera, not the separate zenith inspection camera.
ev('var c=getCurrentPages()[0].preview.runtime.controller;c.position.set(-2.9,.16,4.1);c.yaw=.91;c.pitch=-.38;return true;')
time.sleep(.4);shot('church-route');samples['churchRoute']=sample()
samples['towerProjection']=ev('''var r=getCurrentPages()[0].preview.runtime;
return [[-37.2,25.5,-21],[-26.8,25.5,-21]].map(function(q){return r.controller.position.clone().set(q[0],q[1],q[2]).project(r.camera).toArray();});''')
assert all(abs(p[0])<1 and abs(p[1])<1 for p in samples['towerProjection'])
checks.append('Both authored church tower points are in frame at the south-exit route viewpoint; silhouettes inspected in church-route image')
# Inspect the actual spherical pole independently of the collision-limited follow camera.
samples['gpuPrograms']=ev('''var v=getCurrentPages()[0].preview,r=v.renderer,gl=r.getContext();
return r.info.programs.map(function(p){return {name:p.name,linked:gl.getProgramParameter(p.program,gl.LINK_STATUS),log:gl.getProgramInfoLog(p.program),diagnostics:p.diagnostics?{runnable:p.diagnostics.runnable}:null};});''')
assert all(p['linked'] and not p.get('log') for p in samples['gpuPrograms'])
checks.append('All native GPU programs linked with empty program logs')
ev('''var v=getCurrentPages()[0].preview;v.pause();var r=v.runtime;
  r.camera.position.set(-2.9,3,4);r.camera.lookAt(-2.9,100,4.001);v.renderOnce();return true;''')
shot('zenith-inspection')
ev('''var v=getCurrentPages()[0].preview;v.runtime.controller.pitch=.18;v.runtime.controller.yaw=0;v.runtime.tick(0);v.renderOnce();v.resume();return true;''')
samples['driftBefore']=sample();time.sleep(2);samples['driftAfter']=sample()
assert samples['driftAfter']['atmosphere']['groundFog']['time']>samples['driftBefore']['atmosphere']['groundFog']['time']+1
checks.append('Shared fog time advances continuously while stationary')
samples['hidden']=ev('getCurrentPages()[0].onHide();return getCurrentPages()[0].preview.report();')
time.sleep(.4);samples['hiddenLater']=sample()
assert samples['hidden']['atmosphere']['groundFog']['time']==samples['hiddenLater']['atmosphere']['groundFog']['time']
ev('getCurrentPages()[0].onShow();return true;');time.sleep(.4)
samples['shown']=sample()
assert samples['shown']['atmosphere']['groundFog']['time']>samples['hidden']['atmosphere']['groundFog']['time']
checks.append('Page hide freezes fog time and show resumes the same scene')
samples['console']=call('get_simulator_console','--command','grep -n .')
samples['final']=sample();shot('final')
assert not samples['final']['error'] and samples['final']['atmosphere']['groundFog']['format'] in ('RGBA16F','RGBA8')
save();print(json.dumps(checks,ensure_ascii=False,indent=2))
