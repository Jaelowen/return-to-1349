"""Native GPU checks: full city corners and frozen-scene fog-only frame differences."""
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import json,math,subprocess,time
ROOT=Path(__file__).resolve().parents[1]
def call(tool,*args):
    r=subprocess.run(['wechatide','-c','Codex',tool,'--project',str(ROOT)+'/',*args],capture_output=True,text=True,timeout=45)
    j=json.loads(r.stdout[r.stdout.index('{'):]);assert j.get('ok'),j
    v=j['result']
    while isinstance(v,dict) and 'result' in v:v=v['result']
    if isinstance(v,dict):assert v.get('success',True),v
    return v
def ev(code):return call('automation_evaluate','--fn-source','function(){'+code+'}')
def shot(name):return call('simulator_screenshot','--path',str(ROOT/'validation'/('volume-fog-'+name+'.jpg')))
data={'observedAt':datetime.now(ZoneInfo('Asia/Shanghai')).isoformat(timespec='seconds'),
      'method':'Native WechatIDE real GLBs, production shaders. Paused scene freezes rain/animation/camera; only fog time changes for GPU image differences. Corner cameras are inspection views, not walkable player locations.'}
data['initial']=ev('return getCurrentPages()[0].preview.report();')
assert data['initial']['ready'] and not data['initial']['error']
assert data['initial']['input']['left'] is None and data['initial']['input']['right'] is None
# Let the real frame loop advance ten seconds with no camera or player input.
def state():
    return ev('var r=getCurrentPages()[0].preview.report();return {position:r.position,camera:r.camera,fog:r.atmosphere.groundFog,fps:getCurrentPages()[0].data.fps};')
data['fixedCamera']=[state()]
shot('live-start')
time.sleep(10)
data['fixedCamera'].append(state())
first,last=data['fixedCamera']
assert first['camera']==last['camera'] and first['position']==last['position']
assert last['fog']['time']-first['fog']['time']>=9.5
shot('live-end')
ev('''var p=getCurrentPages()[0],v=p.preview;v.pause();
p.cityFogCheck={time:v.runtime.fog.uniforms.fogTime.value};
p.cityFogCheck.pixels=function(){var gl=v.renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,
 a=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,a);return {a:a,w:w,h:h,error:gl.getError()};};
return true;''')
try:
    # All four authored city corners, well beyond the previous 98x56m footprint.
    data['corners']=[]
    for sx,sz in [(-1,-1),(-1,1),(1,-1),(1,1)]:
        value=ev('''var p=getCurrentPages()[0],v=p.preview,r=v.runtime,u=r.fog.uniforms;
r.camera.position.set('''+str(62*sx)+''',12,'''+str(62*sz)+''');r.camera.lookAt('''+str(64*sx)+''',0,'''+str(64*sz)+''');
v.renderOnce();var fog=p.cityFogCheck.pixels();
var density=u.density.value;
u.density.value=0;v.renderOnce();var clear=p.cityFogCheck.pixels();
u.density.value=density;v.renderOnce();
var sum=0,changed=0,count=0;
for(var y=Math.floor(fog.h*.3);y<Math.floor(fog.h*.7);y+=2)for(var x=Math.floor(fog.w*.4);x<Math.floor(fog.w*.6);x+=2){
 var i=(y*fog.w+x)*4,d=(Math.abs(fog.a[i]-clear.a[i])+Math.abs(fog.a[i+1]-clear.a[i+1])+Math.abs(fog.a[i+2]-clear.a[i+2]))/3;
 sum+=d;if(d>1)changed++;count++;}
return {meanFogDifference:sum/count,changedFraction:changed/count,glError:fog.error};''')
        value.update(x=64*sx,z=64*sz);assert value['glError']==0 and value['meanFogDifference']>.5,value
        data['corners'].append(value)
    ev('var v=getCurrentPages()[0].preview;v.runtime.camera.position.set(0,150,.01);v.runtime.camera.lookAt(0,0,0);v.renderOnce();return true;')
    shot('whole-city')
    # Use actual follow camera at the existing player location.
    ev('var v=getCurrentPages()[0].preview;v.runtime.tick(0);v.renderOnce();return true;')
    data['motion']=[]
    for offset in [0,5,10]:
        value=ev('''var p=getCurrentPages()[0],v=p.preview;
v.runtime.fog.uniforms.fogTime.value='''+str(offset)+''';v.renderOnce();var frame=p.cityFogCheck.pixels();
if(!p.cityFogCheck.base)p.cityFogCheck.base=frame.a;
var sum=0,changed=0,count=0,nearSum=0,nearChanged=0,nearCount=0,base=p.cityFogCheck.base;
for(var y=Math.floor(frame.h*.12);y<Math.floor(frame.h*.55);y+=2)for(var x=Math.floor(frame.w*.2);x<Math.floor(frame.w*.9);x+=2){
 var i=(y*frame.w+x)*4,d=(Math.abs(frame.a[i]-base[i])+Math.abs(frame.a[i+1]-base[i+1])+Math.abs(frame.a[i+2]-base[i+2]))/3;
 sum+=d;if(d>2)changed++;count++;}
// Lower-right road foreground, excluding the character and HUD.
for(var y=Math.floor(frame.h*.06);y<Math.floor(frame.h*.28);y+=2)for(var x=Math.floor(frame.w*.62);x<Math.floor(frame.w*.9);x+=2){
 var i=(y*frame.w+x)*4,d=(Math.abs(frame.a[i]-base[i])+Math.abs(frame.a[i+1]-base[i+1])+Math.abs(frame.a[i+2]-base[i+2]))/3;
 nearSum+=d;if(d>2)nearChanged++;nearCount++;}
return {seconds:'''+str(offset)+''',meanFogOnlyDifference:sum/count,changedFraction:changed/count,
 foregroundMeanDifference:nearSum/nearCount,foregroundChangedFraction:nearChanged/nearCount,glError:frame.error};''')
        data['motion'].append(value);shot('drift-'+str(offset)+'s')
    assert data['motion'][-1]['meanFogOnlyDifference']>.5,data['motion']
    # Read the actual fog pass A channel (fraction of scene light transmitted).
    # Compare the same rays, time, tint and lighting at the previous and current
    # density/height. Temporarily setting just those uniforms isolates visibility.
    data['visibility']=ev('''var v=getCurrentPages()[0].preview,f=v.runtime.fog,u=f.uniforms;
      var density=u.density.value,height=u.height.value,target=f.targets.fog;
      function transmission(){
        v.renderOnce();
        var half=f.report().format==='RGBA16F',w=target.width,h=target.height;
        var pixels=half?new Uint16Array(w*h*4):new Uint8Array(w*h*4);
        v.renderer.readRenderTargetPixels(target,0,0,w,h,pixels);
        var sum=0,n=0;
        for(var y=Math.floor(h*.12);y<h*.55;y+=2)for(var x=Math.floor(w*.2);x<w*.9;x+=2){
          var a=pixels[(x+y*w)*4+3],e=(a>>10)&31,m=a&1023;
          var value=half?(e===0?m*Math.pow(2,-24):(1+m/1024)*Math.pow(2,e-15)):a/255;
          sum+=value;n++;
        }
        return sum/n;
      }
      var values=[];
      try{
        for(var t=0;t<=10;t+=5){
          u.fogTime.value=t;u.density.value=2.35;u.height.value=2.25;
          var before=transmission();u.density.value=density;u.height.value=height;
          values.push({seconds:t,previous:before,current:transmission()});
        }
      }finally{u.density.value=density;u.height.value=height;v.renderOnce();}
      return values;''')
    assert all(0<=s['previous']<s['current']<=1 for s in data['visibility']),data['visibility']
    data['gpuPrograms']=ev('var r=getCurrentPages()[0].preview.renderer,g=r.getContext();return r.info.programs.map(function(p){return {linked:g.getProgramParameter(p.program,g.LINK_STATUS),log:g.getProgramInfoLog(p.program)};});')
    assert all(p['linked'] and not p['log'] for p in data['gpuPrograms'])
finally:
    ev('var p=getCurrentPages()[0],v=p.preview;v.runtime.fog.uniforms.fogTime.value=p.cityFogCheck.time;v.runtime.tick(0);v.renderOnce();delete p.cityFogCheck;v.resume();return true;')
# Real movement via the page touch handler and production frame loop.
start=state()
ev('''var p=getCurrentPages()[0],v=p.preview,r=v.report(),a={identifier:134980,x:100,y:r.viewport.height-80};
function send(type,t){p.forwardCanvasEvent({type:type,touches:type==='touchend'?[]:[t],changedTouches:[t]});}
send('touchstart',a);send('touchmove',{identifier:a.identifier,x:a.x,y:a.y-52});
setTimeout(function(){p.volumeWalk=v.report();send('touchend',a);},6500);return true;''')
time.sleep(7)
walk=ev("var p=getCurrentPages()[0],r=p.volumeWalk;delete p.volumeWalk;return {position:r.position,walking:r.cycle.walking,contacts:r.footsteps.contacts};")
assert walk['walking'] and math.dist(start['position'],walk['position'])>3,walk
shot('walk')
ev('''var p=getCurrentPages()[0],r=p.preview.report(),a={identifier:134981,x:r.viewport.width*.8,y:r.viewport.height*.5},
b={identifier:a.identifier,x:a.x-r.viewport.height*.40,y:a.y};
p.forwardCanvasEvent({type:'touchstart',touches:[a],changedTouches:[a]});
p.forwardCanvasEvent({type:'touchmove',touches:[b],changedTouches:[b]});
p.forwardCanvasEvent({type:'touchend',touches:[],changedTouches:[b]});return true;''')
time.sleep(.3)
orbit=state()
assert orbit['fog']['coverage']==start['fog']['coverage'] and orbit['camera']!=start['camera']
assert math.dist(orbit['position'],walk['position'])<.15
shot('orbit')
data.update(walk=walk,orbit=orbit)
data['final']=ev('return getCurrentPages()[0].preview.report();')
data['console']=call('get_simulator_console','--command','grep -n .')
(ROOT/'validation/volume-fog-wechat.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'corners':data['corners'],'motion':data['motion'],'gpuPrograms':len(data['gpuPrograms'])},ensure_ascii=False,indent=2))
